# Market Food — Agent Kit untuk Cline

Isi:
- `docs/PRD.md` — kebutuhan produk (sumber kebenaran)
- `docs/PROMPTS.md` — urutan prompt P0–P14 untuk Cline
- `docs/STATUS.md` — papan progres yang dibaca dan ditulis agent
- `AGENTS.md` — 8 peran agent (ORCH, DB, API, PAY, ROUTE, WEB, MOB, QA)
- `.agents/rules/` — aturan otomatis untuk agent (inti + keamanan/pembayaran)
- `.agents/skills/` — 9 skill: prisma-migration, rbac-endpoint, payment-webhook, refund-flow, route-clustering, expo-screen, write-tests, security-review, invoice-pdf
- `.clineignore` — file yang tidak boleh dibaca Cline (termasuk `.env`)

Pasang: salin semua ke root repo (termasuk folder tersembunyi), buka di VS Code, ikuti bagian "Persiapan" di `docs/PROMPTS.md`, lalu mulai dari P0.
