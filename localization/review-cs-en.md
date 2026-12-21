# Jazyková revize Aurinu pro češtinu a angličtinu

Revize vychází z katalogu v PR 1678. Návrhy pro statické texty jsou v souboru translations.json pod csDraft a enDraft. Aplikace dál čte původní texty. Změny ve větách, které se skládají za běhu, jsou níže. Závorky označují hodnoty z programu.

## Co jsme prošli

Kontrola zahrnula 7 744 unikátních dvojic z hlavního iOS katalogu a volání L na serveru. Porovnali jsme čísla a základní zástupné znaky, vyhledali doslovné překlady, opakování a zbytky vývojářských výrazů. Gemini dostalo čtyři části katalogu bez uživatelských dat. Vybrané nálezy jsme ověřili v kódu.

U 546 dynamických volání jsme oddělili pevný text od proměnných. Ve 103 případech byly obě strany jen výrazy bez čitelného textu. Ty je potřeba posoudit až po dosazení skutečných variant na testovacích příkladech. Kontrola nepokrývá všechny možné kombinace, soukromé prompty, samostatné systémové texty ani vzhled v aplikaci.

## Věty sestavované na serveru

| Místo v kódu | Česky | Anglicky |
| --- | --- | --- |
| activity-chat-edits.js, MERGE_GAP_MINUTES | Mezi aktivitami je pauza delší než {limit} minut. Proto je nejde spojit do jednoho tréninku. | The gap between these activities is over {limit} minutes, so they can’t be merged into one workout. |
| gym-intensity.js, dolní hranice | {min} a více opakování v rezervě | {min}+ reps in reserve |
| gym-intensity.js, přesný odhad | přibližně {n} opakování v rezervě | about {n} reps in reserve |
| gym-intensity.js, rozmezí | {min}–{max} opakování v rezervě | {min}–{max} reps in reserve |
| strength-generator.js, pain.parts | Kvůli dříve zmíněné bolesti ({partie}) vynechávám cviky, které tyto partie zatěžují. | You mentioned pain in these areas ({areas}), so I’ve left out exercises that put strain on them. |
| training-plans.js, shorter | Na trénink máš ten den {minutes} min místo plánovaných {planMinutes} min. Proto je kratší. | You have {minutes} min available that day, so I shortened the planned {planMinutes}-minute workout. |
| week-revision.js, rpe | Náročnost {rpe} z 10 odpovídá plánu. Zbytek týdne nechávám beze změny. | Your effort of {rpe} out of 10 was on target. I’m keeping the rest of the week as planned. |
| workload-ratio.js, mono | Tréninková monotónnost je {mono}. Zátěž se mezi dny liší příliš málo. Střídej náročné dny s lehčími a zařaď den volna. | Your training monotony score is {mono}. Your daily training load varies too little. Alternate hard and easy days and include a rest day. |
| workout-library.js, resized | Délku tréninku jsem upravil z {old} na {new} min. Zaměření zůstává stejné | I changed the workout from {old} to {new} minutes. The training focus is unchanged |

Při zapojení zachovej jednotné číslo pro 1 opakování a anglické „1 rep“. U poslední věty doplňuje program tečku nebo dvojtečku a poznámky. Nepřidávej druhou tečku.

## Rozhodnutí před vydáním

- U samostatných starších popisků „2 reps left“ nelze dohledat použití. Ponech je beze změny. V gym-intensity.js se naopak rezerva počítá přímo z RPE.

- „Z fotky“ má v anglickém souboru dvě hodnoty. Na obrazovkách PhotoItemsView a ProDemo jde o výsledek rozpoznání. Použij v obou případech „From your photo“ a při migraci nech jen jeden klíč.
- „Pražský půlmaraton“ a „Chicago Marathon“ jsou místní příklady v prázdném poli názvu závodu. Nejde o překlad uživatelova závodu. Oba příklady mohou zůstat.
- VO2maxPage používá u rozdílu věku jedno desetinné místo. U hodnoty 1,6 ponech „roku“. V testu zkontroluj také hodnoty 0, 1 a 5 po zaokrouhlení.
- U souhlasu s předáváním údajů ponech výslovně příjemce, USA, druhy dat i možnost vypnutí. Delší souhlas navíc zmiňuje denní souhrn a noční paměť. Nezaměň oba texty.
- Na malém telefonu zkontroluj zejména štítek sedmidenní svalové zátěže, ranní připravenost, procenta a hodnoty s delšími názvy posiloven. U hlášek připojovaných k odstavci zkontroluj mezery na hranicích.
