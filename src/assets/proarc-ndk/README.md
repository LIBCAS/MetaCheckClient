# Formuláře NDK převzaté z ProArcu

Metacheck používá pro model `page` pole editoru NDK strany z `proarc-client`.
Pro všechny ostatní modely používá kompletní definice `NdkMonographVolume` pro RDA a AACR.
Volba formuláře nemění model objektu uložený v API.

Import zahrnuje strukturu a atributy polí, povinnost a maximální počet výskytů uvedený
v šabloně, výchozí hodnoty, nápovědy, číselníky a české a anglické překlady.
Vnořené a opakované elementy se editují v kontextu konkrétního výskytu.
Neznámé elementy, atributy, identifikátory ID a rozšíření MODS se zachovávají.
Historii `metakatProvenance` nadále doplňuje server při uložení.

## Aktualizace ze zdrojového repozitáře

Z kořene klienta spusťte:

```shell
node scripts/import-proarc-ndk.cjs /cesta/k/proarc-client
```

Zdrojový ProArc musí mít nainstalovaný svůj parser `json-6` v `node_modules`.
Klient Metacheck tento parser ani běžící ProArc za provozu nepotřebuje.

Původní šablony JSON6 jsou uloženy vedle tohoto souboru. `source-manifest.json`
obsahuje původní cesty, SHA-256 zdrojových souborů a popis úprav historických
selektorů, které jsou v původním ProArcu řešeny jeho modelovými třídami.
Vygenerované definice jsou v `ndk-definitions.generated.ts`; společné názvy a
překlady ProArcu jsou oddělené v překladovém prostoru `proarc`.

Značky M, MA a O i explicitní povinnost pocházejí z definic ProArcu. Povinná pole
se kontrolují uvnitř použitých částí formuláře; nepoužité volitelné části se
nezapisují jako prázdné elementy. Při uložení API ověřuje výsledné XML podle MODS 3.8.
