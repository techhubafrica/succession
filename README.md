# Aegis

Succession, performance and leave for any institution. The workspace wears the colours, words and approval chain of an industry pack. A human approves every draft.

## Run

```bash
cd aegis
npm install
npm run dev
```

Open http://localhost:3000. The sample bank is Meridian, Airport City branch, Accra.

| Username | Role |
| --- | --- |
| `admin` | Institution executive |
| `hr.officer` | HR |
| `branch.manager` | Branch manager |
| `supervisor` | Retail supervisor |
| `employee` | Teller (Abena Owusu) |
| `platform` | Aegis platform admin |

Password for all of them: `Admin123!`

Sign in and you land in a workspace that already has a leave tracker, a review chain, a 9-box, and three AutoPilot drafts waiting for HR. Reset sample data from Brand studio if a trial registration renames the institution.

## Checks

```bash
npm test
npm run build
```

Leave day counts, the sick-leave shortcut, maternity routing, probation, KPI direction and the demo password are covered in `tests/engines.test.ts`.

## Scope

This is the R0 product described in `ARCHITECTURE.md`: packs, sectors, brand, organisation, the performance and leave engines, succession, and a human-gated inbox. It stores the workspace in a local JSON file so it runs without Postgres. Production tenancy is designed, not turned on.
