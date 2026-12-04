# Database layer — provider abstraction

Camada de persistência de pets e tutores. Toda a aplicação fala com a interface `IPetRepository`; o backend real (MongoDB ou filesystem) é trocado por variável de ambiente.

## Estrutura

```
src/lib/
└── repository/
    ├── interface.ts       # PetRepository + Seedable — contratos de domínio
    ├── local.ts           # LocalPetRepository (filesystem JSON)
    ├── mongodb.ts         # MongoPetRepository (três collections)
    ├── factory.ts         # PetRepositoryFactory — seleção de provider + singleton
    └── index.ts           # barrel puro
```

## Provider selection

```bash
DATABASE_PROVIDER=local    # padrão — data/local.db.json
DATABASE_PROVIDER=mongodb  # produção — exige MONGODB_URI
```

## API

`src/lib/repository/index.ts` exporta a `PetRepositoryFactory`, que constrói e cacheia o provider ativo (singleton):

```ts
const repository = PetRepositoryFactory.getInstance();  // sempre Seedable

repository.getPetEntry(hashId): Promise<PetEntry>     // PetEntry = missing | reserved | active | lost
repository.registerPet(hashId, pet, { verifiedEmail? }): Promise<boolean> // cadastro público: só grava em id `reserved`
repository.countPetsAffectedBy(guardian): Promise<number> // quantas páginas mudariam ao salvar esse tutor com o e-mail confirmado
repository.setPet(hashId, pet): Promise<void>         // grava sem condição: só seed/admin
repository.listPetEntries(): Promise<Array<{ id, status, name? }>>  // mais recentes primeiro

// scripts/admin only (Seedable):
repository.reservePetId(hashId): Promise<boolean>   // true = reservou agora, false = id já existia
repository.listPetIds(): Promise<string[]>

PetRepositoryFactory.reset(): void  // usado por testes entre casos
```

Os estados são os do domínio (`PetStatus` em `src/types/pet.ts`), os mesmos que o provider grava — não há tradução entre camadas:

| Estado     | Quando                                                       |
| ---------- | ------------------------------------------------------------ |
| `missing`  | Nenhum registro pro hashId (nunca foi emitido)               |
| `reserved` | Id emitido (QR gerado), ainda sem dados de pet               |
| `active`   | Pet cadastrado                                               |
| `lost`     | Pet cadastrado e marcado como perdido (`lostEvent` aberto)   |

**Status desconhecido:** o banco não é tipado em runtime. Um registro com `status` fora de `reserved \| active \| lost` (editado à mão, escrito por outra versão) nunca é publicado: `getPetEntry` responde `missing` (404) e `listPetEntries` o omite, com um `console.warn` com o id. Os providers usam `isPetStatus` / `isRegisteredStatus` (`src/types/pet.ts`) nessa fronteira.

## Modelo de dados

Cada provider modela os dados de um jeito diferente, otimizado pro seu caso de uso:

### LocalPetRepository

Flat. Um único JSON em `data/local.db.json`, mesma estrutura do mock `src/data/pets.json`:

```json
{
  "<hashId>": null,             // slot reservado
  "<hashId>": <Pet>             // perfil completo (guardians e lostEvent embedados)
}
```

Sem split de collection, sem histórico de lost events e sem dedup de tutores, com uma exceção: o tutor principal cadastrado com e-mail confirmado ganha a marca interna `shared`, e as cópias marcadas com o mesmo e-mail são atualizadas juntas, como o documento compartilhado do Mongo. É só dev/teste — manter o arquivo legível e fácil de editar à mão é mais importante que reproduzir a normalização do banco real.

### MongoPetRepository

Três collections. Pets referenciam tutores via `guardianIds: ObjectId[]` (ordem importa — índice 0 é o principal). Em `setPet` (seed/admin), tutores com email são deduplicados, então um casal com dois pets compartilha um único documento e atualizar o telefone reflete em todos. O cadastro público (`registerPet`) só compartilha o do tutor principal com e-mail confirmado: os demais tutores ganham documentos próprios do pet. Lost events vivem em coleção própria com `petId` apontando pro pet, e o evento "aberto" (se houver) é descoberto pelo filtro `{ petId, endedAt: null }` — eventos resolvidos ficam como histórico.

Três collections (`pets`, `guardians` e `lost_events`) com índices criados sob demanda na primeira conexão. A collection de eventos já se chamou `lostEvents`: se um banco ainda a tiver com o nome antigo, ela é renomeada para `lost_events` nessa mesma primeira conexão (com documentos e índices).

```js
db.guardians.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
db.pets.createIndex({ guardianIds: 1 });
db.pets.createIndex({ status: 1 });
db.lost_events.createIndex({ petId: 1, endedAt: 1 });
```

Leitura de `/tag/<hashId>` é uma agregação com dois `$lookup` — uma round-trip pro banco:

```js
db.pets.aggregate([
  { $match: { _id: hashId } },
  { $lookup: { from: "guardians", localField: "guardianIds", foreignField: "_id", as: "guardians" } },
  {
    $lookup: {
      from: "lost_events",
      let: { pid: "$_id" },
      pipeline: [{ $match: { $expr: { $and: [{ $eq: ["$petId", "$$pid"] }, { $eq: ["$endedAt", null] }] } } }],
      as: "openLostEvents",
    },
  },
]);
```

A ordem de `guardianIds` é preservada após o lookup (o provider reordena com base no array original). O lookup do lost event traz no máximo um documento (o aberto), exposto como `pet.lostEvent`.

#### Cadastro público (`registerPet`)

É a única escrita que um visitante anônimo dispara (o formulário de `/tag/<id>`):

1. Com `verifiedEmail` igual ao e-mail do tutor principal, busca o documento compartilhado desse e-mail (`email`), criando-o se não existir, sem alterar um existente.
2. Insere um documento novo em `guardians` para cada um dos outros tutores, com o e-mail em `contactEmail`. Esse campo fica fora do índice único de `email`, então um e-mail não confirmado nunca encontra nem altera o contato de outra pessoa.
3. `updateOne({ _id: hashId, status: "reserved" }, ...)`, sem upsert. A verificação e a escrita são um passo atômico: id desconhecido ou já cadastrado responde `false` (e os documentos criados nos passos 1 e 2 são apagados).
4. Só então grava nome, celulares e redes sociais no documento compartilhado, o que vale para todos os pets que o usam.

Quem chama é responsável por só passar `verifiedEmail` depois de conferir o código (`submitPet`).

#### Write de pet (`setPet`, seed/admin)

1. Lê os `guardianIds` antigos do pet (se existir) para identificar órfãos.
2. Pra cada `Guardian` em `pet.guardians`:
   - Tem email? `findOneAndUpdate({ email }, ..., { upsert: true })` — dedup por email.
   - Sem email? `insertOne` — sempre cria um novo.
3. Deleta guardian docs sem email que não estão mais referenciados pelo pet.
4. `updateOne({ _id: hashId }, { $set: { ..., guardianIds }, $setOnInsert: { createdAt } }, { upsert: true })`.
5. Reconcilia o lost event:
   - `status === "lost"`: garante exatamente um evento aberto. Se já existir um (`{ petId, endedAt: null }`), atualiza só os campos mutáveis (`lastSeenLocation`, `lastSeenAt`, `alerts`) — `startedAt` nunca é sobrescrito. Senão, insere um novo.
   - `status === "active"`: fecha qualquer evento aberto pra esse pet com `endedAt = now`. O documento fica na coleção como histórico.

Sem transação: se o write do pet falhar depois dos guardiões serem upsertados, guardiões com email são idempotentes na próxima tentativa. Guardiões sem email serão limpos na próxima chamada bem-sucedida de `setPet`. Envolva em sessão/transaction se um replica set estiver disponível.

## Configuração

### Local (zero setup)

Nada a fazer. `bun dev` já roda — o provider `local` grava em `data/local.db.json`.

### MongoDB

```bash
# Sobe o container
docker-compose up -d mongodb

# .env.local
DATABASE_PROVIDER=mongodb
MONGODB_URI=mongodb://localhost:27017/viewpet

# Popula
bun run seed
```

Pra produção (Atlas, Railway, etc.):

```bash
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/viewpet
```

## Testes

Os testes usam `LocalPetRepository` com um arquivo isolado (`data/test.db.json`) — sem Mongo, sem Docker.

```bash
bun test src/lib/__tests__/database.test.ts
```

Pra testar o provider Mongo especificamente existe `mongodb.test.ts` que sobe um `mongodb-memory-server` em memória — não exige container externo.

## Adicionando um novo provider

1. Cria `src/lib/repository/<nome>.ts` com uma classe que implementa `Seedable` (ou só `PetRepository` de `@/lib/repository` se não precisar de reserva/listagem).
2. Adiciona o case no `PetRepositoryFactory` (`factory.ts`).
3. Estende `DatabaseProviderType`.
4. Documenta o novo `DATABASE_PROVIDER=<nome>` no README raiz.
