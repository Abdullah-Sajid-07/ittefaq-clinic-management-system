# Ittefaq Clinic Management System

Clinic management web app built for Ittefaq Homeopathic Clinic & Store, Sargodha. It works offline as a PWA using IndexedDB and syncs to Firebase Firestore when back online.

## Features

- Patient records and visit history
- New visit entry and follow-up tracking
- Medicine inventory and stock imports
- Point of sale (POS), sales, purchases, and printable receipts
- Offline storage with background Firebase cloud sync
- Role-based access with invite claiming (`firestore.rules`)

## Tech Stack

- React 19, TypeScript, Vite 8
- Tailwind CSS v4
- Firebase Auth and Firestore
- IndexedDB (`idb`) and `vite-plugin-pwa`
- Framer Motion and Lucide icons

## Project Structure

```text
.
├── design/
├── dev-dist/
├── public/
├── src/
│   ├── components/
│   │   ├── BotanicalGraphics.tsx
│   │   ├── BottomDock.tsx
│   │   ├── ClinicModals.tsx
│   │   ├── ErrorBoundary.tsx
│   │   ├── MotionPrimitives.tsx
│   │   ├── NewVisitView.tsx
│   │   ├── PatientDetailView.tsx
│   │   ├── PatientsView.tsx
│   │   ├── PosView.tsx
│   │   ├── PurchaseModal.tsx
│   │   ├── PwaSyncBar.tsx
│   │   ├── ReceiptModal.tsx
│   │   ├── StockImportModal.tsx
│   │   ├── StoreStockView.tsx
│   │   └── SyncCenterModal.tsx
│   ├── data/
│   │   └── seedData.ts
│   ├── services/
│   │   ├── cloudSync.ts
│   │   ├── firebase.ts
│   │   └── localDb.ts
│   ├── types/
│   │   └── clinic.ts
│   ├── utils/
│   │   ├── format.ts
│   │   ├── stockImport.test.ts
│   │   ├── stockImport.ts
│   │   ├── syncLogic.test.ts
│   │   └── syncLogic.ts
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── .env.example
├── .gitignore
├── bun.lock
├── eslint.config.mjs
├── favicon.ico
├── firebase-applet-config.json
├── firebase-blueprint.json
├── firestore.rules
├── index.html
├── metadata.json
├── package.json
├── security_spec.md
├── tsconfig.json
└── vite.config.ts
```

## Local Development

Install dependencies:

```bash
npm install
```

Copy `.env.example` to `.env` if you need local environment variables, then start the dev server:

```bash
npm run dev
```

The app runs on port `3000`.

Other scripts from `package.json`:

```bash
npm run build
npm run preview
npm run lint
npm run clean
```
