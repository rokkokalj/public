# public

Javne strani Roka Kokalja, objavljene prek GitHub Pages. Vse tukaj je javno: ne dodajaj zasebnih ali zdravstvenih podatkov (ti so v zasebnem repu `personal`).

Knjižnica (kazalo): `index.html` → https://rokkokalj.github.io/public/

| Pot | Vsebina |
|---|---|
| `pocitnice/2026-jesenski-oddih/jesenski_oddih_2026.html` | Jesenski oddih 2026: Kras, konji in kolo |
| `jahanje/index.html` (+ `jahanje/img/`) | Imenik ponudnikov jahanja: vsa Slovenija, hrvaška Istra, Tržaško. Popravke in predloge obiskovalci oddajo kot GitHub issue (oznake `popravek`, `nov-ponudnik`, `predlog`). |
| `osnutki/` | Orodje za osnutke (LinkedIn objave, ideje, članki). Besedila niso v tem repu. |

Nova stran: dodaj datoteko v ustrezno mapo in vrstico v `index.html` ter v to tabelo.

## Osnutki

Stran: https://rokkokalj.github.io/public/osnutki/

Orodje je javno, osnutki pa ne. Branje in pisanje gre v zasebni repo `rokkokalj/personal`, datoteka `osnutki/drafts.json`. Vsak shranjen zapis je commit s kratkim sporočilom. Žeton (fine-grained personal access token) prilepiš enkrat; ostane samo v `localStorage` tega brskalnika. Gumb **Odjava** ga pozabi. Na GitHubu ga prekličeš posebej, če ga nočeš več.

Žeton:

1. Odpri [nov fine-grained žeton](https://github.com/settings/personal-access-tokens/new). Ime lahko je Osnutki.
2. Repository access: **Only select repositories** → samo `rokkokalj/personal`.
3. Repository permissions → **Contents: Read and write**. Vse drugo pusti na No access. Account permissions pusti prazne.

Če datoteke še ni, stran ponudi prazno `{ "version": 1, "drafts": [] }` in je ne ustvari, dokler tega ne potrdiš. Če se datoteka med shranjevanjem spremeni (zastarel SHA, npr. drug zavihek), stran naloži svežo različico z GitHuba in to pove; prejšnje besedilo lahko še vedno shraniš čez njo. Brez povezave besedilo ostane na zaslonu, dokler shranjevanje ne uspe.

Oblika osnutka: `id`, `title`, `kind` (`objava`, `ideja`, `clanek`), `status` (`osnutek`, `pregled`, `objavljeno`, `ideja`), `langs`, `date`, `source`, `comment` (prvi komentar), `notes`, `sl`, `en`, `enAlt`, `enAltLabel`. Neobvezno `archived: true` osnutek skrije s seznama. Brisanje vpraša za potrditev. Prvo shranjevanje lahko uredi zamik in vrstni red polj v JSON, besedila ne spremeni.

Preizkusi, z ponarejenim GitHub API-jem in brez pravih osnutkov: `node --test osnutki/test/*.test.js`
