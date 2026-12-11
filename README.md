# Toplo-Hladno

Dnevna geografska igra o Hrvatskoj. Svaki dan jedan tajanstveni **grad** (od 128 gradova) i jedna tajanstvena **županija** (od 21). Upisuješ pokušaje, a svaki se oboji na karti: što je boja toplija, to si bliže. Mehanika je ista kao u igri Globle, samo s Hrvatskom umjesto svijeta.

- **Grad dana**: udaljenost od središta do središta grada.
- **Županija dana**: udaljenost od granice do granice (susjedne županije = 0 km).
- Neograničen broj pokušaja; nova zagonetka u ponoć po hrvatskom vremenu (isti za sve igrače).
- Statistika i nizovi po načinu igre, dijeljenje rezultata emotikonima, vježba, noćni način, visoki kontrast.

## Pokretanje

```powershell
npm install
npm run dev
```

Otvori http://localhost:5173.

## Objava

```powershell
npm run build
```

Mapa `dist/` je statična stranica (relativne putanje) i može se staviti na GitHub Pages, Netlify, Cloudflare Pages ili bilo koji web poslužitelj.

## Testovi

```powershell
npm test
```

## Podaci

Gotovi podaci su u `src/data/` i ne treba ih ponovno generirati. Ako želiš (npr. nakon promjene popisa gradova u `scripts/data/`):

```powershell
npm run build-data
```

Skripta preuzima izvore u `scripts/.cache/` (~220 MB) i provjerava da ima 556 JLS, 128 gradova i 21 županiju.

| Što | Izvor | Licenca |
|---|---|---|
| Granice gradova/općina | Eurostat GISCO LAU 2021 (1:1M) | © EuroGeographics |
| Susjedne države | Eurostat GISCO Countries 2020 | © EuroGeographics |
| Pripadnost županijama | geoBoundaries HRV ADM1 (OpenStreetMap) | ODbL |
| Središta gradova, broj stanovnika | Wikidata | CC0 |

Inspirirano igrom [Globle](https://globle-game.com). Ovo je samostalna implementacija, bez koda ili grafike originala.
