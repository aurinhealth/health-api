# Aurin – translation guide DE / FR / ES (v1, 2026-12-17)

Aurin is an iPhone fitness and health app (AI coach, Ride, Run, Swim, Gym, sleep, food). Source = English (Czech shown for meaning). Write as a native-speaking professional app localizer would: natural, short, friendly, never word-for-word.

## Voice
- Always informal: DE du (dein, dir), FR tu (ton, ta, tes), ES tú (tu, tus). Never Sie / vous / usted.
- Spanish: neutral European Spanish (Spain). Avoid regionalisms.
- Coach texts: warm, direct, short sentences. No hype, no exclamation marks unless EN has one.
- Buttons and short actions: DE infinitive („Training starten“), FR infinitive („Démarrer la séance“), ES infinitive („Empezar entrenamiento“). Full sentences addressed to the user use imperative du/tu/tú.
- Loading states ("Reading your profile", "Building your Today") are states, not commands: DE „Dein Profil wird geladen…“, FR „Chargement de ton profil…“, ES „Cargando tu perfil…“.
- Do not add a full stop, ! or ? that the English does not have. Keep „…“ as the single character …, never "...".
- Keep labels about as short as English (aim ≤ 1.3× length). Prefer the shorter natural word.
- Medical: wellness wording only, never diagnosis.

## Numbers
Decimal numbers inside text may use the local decimal comma (0,75); everything else about numbers stays.

## Typography
- DE: quotes „…“, numbers stay as in source.
- FR: narrow no-break space (U+202F) before ? ! ; : and inside « » ; apostrophe ’.
- ES: opening ¿ and ¡ ; quotes “…”.

## Never change
Placeholders (%@ %d %lld %1$@ {0} ${x} %% \n) and the ORDER of non-positional printf ones (%@, %d, %lld); positional %1$@ and {0} {1} may be reordered when the language needs it; numbers, units (kg km m g W kcal bpm), and names: Aurin, Aurin Pro, Aurin Age, Aurin Coach, My form, App Store, Apple Health, Apple Watch, HealthKit, Google Health, Intervals.icu, Strava, Garmin, Wahoo, OpenAI, VO2max, FTP, HRV, RPE, RIR, CTL, TSS, TSB, CSS, BMI, Z1–Z5, 1RM.

## Glossary (EN → DE | FR | ES)
- Today (tab) → Heute | Aujourd’hui | Hoy
- Training (tab) → Training | Entraînement | Entrenamiento
- Food (tab) → Ernährung | Nutrition | Nutrición ; food (what you eat) → Essen | repas / aliments | comida / alimentos
- Health (tab) → Gesundheit | Santé | Salud
- Ride (sport) → Radfahren | Vélo | Ciclismo ; a ride → Ausfahrt / Radeinheit | sortie vélo | salida en bici ; riding → Radfahren | vélo | ciclismo (NEVER Reiten / monter / cabalgar)
- Run (sport) → Laufen | Course à pied | Carrera ; a run → Lauf | sortie / course | carrera / rodaje
- Swim → Schwimmen | Natation | Natación
- Gym (sport) → Krafttraining | Musculation | Gimnasio ; gym (place) → Fitnessstudio | salle de sport | gimnasio (NEVER Turnhalle / gymnase)
- Workout → Training (or Einheit) | séance | entrenamiento ; session → Einheit | séance | sesión
- Coach → Coach | coach | entrenador (one word per language everywhere; never Trainer / entraîneur; the name "Aurin Coach" stays as is)
- Readiness → Tagesform | Forme du jour | Preparación
- Strain / day strain → Belastung / Tagesbelastung | Effort / Effort du jour | Esfuerzo / Esfuerzo del día (NEVER Stamm / souche / cepa / tension / pression)
- Training load → Trainingslast | charge d’entraînement | carga de entrenamiento
- Recovery → Erholung | Récupération | Recuperación
- Sleep need / sleep debt → Schlafbedarf / Schlafdefizit | besoin / dette de sommeil | necesidad / deuda de sueño
- Bedtime → Schlafenszeit | heure du coucher | hora de dormir
- Set / rep(s) → Satz / Wdh. (Wiederholungen) | série / rép. (répétitions) | serie / rep. (repeticiones) (NEVER représentants / representantes)
- Reps in reserve → Wiederholungen in Reserve | répétitions en réserve | repeticiones en reserva
- Warm-up / cool-down → Aufwärmen / Cool-down | échauffement / retour au calme | calentamiento / vuelta a la calma
- Rest (between sets) → Pause | repos | descanso ; rest day → Ruhetag | jour de repos | día de descanso
- Brick → Koppeltraining | enchaînement | sesión combinada
- Taper → Tapering | affûtage | puesta a punto
- Pace → Pace (run) / Tempo | allure | ritmo ; threshold pace → Schwellenpace | allure seuil | ritmo umbral
- Log (food, a workout) → eintragen | ajouter / enregistrer | registrar (NEVER Log-, bois, de registro)
- Journal → Tagebuch | journal | diario
- Settings → Einstellungen | Réglages | Ajustes ; Notifications → Mitteilungen | notifications | notificaciones
- AI → KI | IA | IA
- Free trial → kostenlose Testphase (noun) / kostenlos testen (button) | essai gratuit | prueba gratuita ; subscription → Abo | abonnement | suscripción ; /mo, /yr → /Monat, /Jahr | /mois, /an | /mes, /año
- Promo code → Aktionscode | code promo | código promocional
- Auto (setting) → Automatisch | Auto | Automático
- Race (event) → Rennen / Wettkampf | compétition | competición (do not use course / carrera for an event, those mean the Run sport)
- Coaching → Coaching | coaching | entrenamiento personalizado
- Week plan → Wochenplan | plan de la semaine | plan semanal

## Checks after translating
Every English sentence must be translated; nothing dropped or added. Agreed with Gemini 2026-12-17.
- Done (button) → Fertig | Terminé | Listo (same as translations.json; use the same word when a text says "tap Done")
- Locale codes and API values (en, short) are not copy: keep them as in the source unless the code formats numbers or dates with them
