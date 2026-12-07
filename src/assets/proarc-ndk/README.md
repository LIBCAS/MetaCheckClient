# Formuláře NDK převzaté z ProArcu

Metacheck používá formuláře odpovídající modelu objektu a jeho hierarchii.
Importuje 14 šablon ProArcu pro RDA i AACR a pole editoru NDK strany.
Volba formuláře nemění model objektu uložený v API. Katalogizační pravidla se při
výběru objektu načtou z `recordInfo/descriptionStandard`, výchozí jsou RDA.

## Výběr formuláře

Hierarchie pochází ze struktury dávky a dědí se z nejbližšího rodiče, který ji uvádí.
Struktura se načítá i při zobrazení seznamu nebo náhledů, nejen ve stromovém pohledu.

| Hierarchie | Typ objektu | Šablona ProArcu |
| --- | --- | --- |
| `periodical` | `title` | `NdkPeriodical` (`model:ndkperiodical`) |
| `periodical` | `volume` | `NdkPeriodicalVolume` |
| `periodical` | `issue` | `NdkPeriodicalIssue` |
| `periodical` | `supplement` | `NdkPeriodicalSupplement` |
| `multipart` | `title` | `NdkMonographTitle` |
| `multipart` | `volume` | `NdkMonographUnit` |
| `monograph` | `title`, `volume` | `NdkMonographVolume` |
| `monograph`, `multipart` | `supplement` | `NdkMonographSupplement` |
| libovolná | `article` | `NdkArticle` |
| libovolná | `chapter` | `NdkChapter` |
| libovolná | `map` | `NdkMap` |
| libovolná | `graphic` | `NdkGraphic` |
| libovolná | `picture` | `NdkPicture` |
| libovolná | `sheetmusic` | `NdkSheetMusic` |
| libovolná | `page`, `ndkpage` | editor NDK strany |

Přímé názvy podporovaných modelů ProArcu (například `model:ndkmonographunit`)
mají přednost před hierarchií. Alias `ndkperiodicaltitle` odkazuje na `ndkperiodical`.
Bez explicitní hierarchie se využívá struktura (číslo periodika, titul se svazky);
samostatné `title` a `volume` bez těchto údajů používají `NdkMonographVolume`.
Neznámé modely nebo hierarchie zobrazí informaci o chybějícím formuláři.

Import zahrnuje strukturu a atributy polí, povinnost a maximální počet výskytů uvedený
v šabloně, výchozí hodnoty, nápovědy, číselníky a české a anglické překlady.
Vnořené a opakované elementy se editují v kontextu konkrétního výskytu.
Neznámé elementy, atributy, identifikátory ID a rozšíření MODS se zachovávají.
Historii `metakatProvenance` nadále doplňuje server při uložení.

## Aktualizace ze zdrojového repozitáře

Při každém `npm run build` (i `npm run watch`) se automaticky stáhnou aktuální
definice a překlady z větve `master` repozitáře
[proarc/proarc-client](https://github.com/proarc/proarc-client).
Všechny soubory se načítají ze stejného commitu. Build proto potřebuje přístup
na `api.github.com` a `raw.githubusercontent.com`; při chybě stažení nebo validace
se zastaví bez použití starých definic. Během režimu watch se import provede při spuštění.

Samostatnou aktualizaci lze spustit příkazem:

```shell
npm run import:proarc
```

Pro ruční import z lokálního checkoutu zůstává k dispozici:

```shell
node scripts/import-proarc-ndk.cjs /cesta/k/proarc-client
```

Parser `json-6` je vývojová závislost Metachecku; instalace závislostí ProArcu není potřeba.
Klient Metacheck tento parser ani běžící ProArc za provozu nepotřebuje.

Původní šablony JSON6 jsou uloženy vedle tohoto souboru. `source-manifest.json`
obsahuje zdrojovou větev a commit při stažení z GitHubu, původní cesty,
SHA-256 zdrojových souborů a popis úprav historických
selektorů, které jsou v původním ProArcu řešeny jeho modelovými třídami.
Vygenerované definice jsou v `ndk-definitions.generated.ts`; společné názvy a
překlady ProArcu jsou oddělené v překladovém prostoru `proarc`.

Značky M, MA a O i explicitní povinnost pocházejí z definic ProArcu. Povinná pole
se kontrolují uvnitř použitých částí formuláře; nepoužité volitelné části se
nezapisují jako prázdné elementy. Při uložení API ověřuje výsledné XML podle MODS 3.8.
