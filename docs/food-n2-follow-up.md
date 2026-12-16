# Food N.2 remaining work

Keep deployment separate from the current App Store release. No image work or paid services in this scope.

## Before beta

- Rebuild the private recipe index for the new component macros and equipment. Deploy the compatible server before installing the client. Check legacy shopping requests and the previous client against the new server.
- Run the library audit locally with the private source. Inspect flagged ingredient labels in both languages and independently check all declared allergens and substitutions against the original food records. The keyword check covers only a subset. Run a second check on raw versus cooked weights and drained tins.
- Replace unbound quantities in cooking instructions with reviewed ingredient and component references. Check both languages, divided liquids, pantry seasoning, fractions, temperatures and cooking vessels. Unresolved amounts currently retain their original wording with a warning.
- Verify on device that the weekly cooking screen, a day opened directly, swaps and the shopping list agree for four people over four days and eight people over seven. Resolve partial weeks, changes after shopping and a plan first opened midweek. Separate frozen components from fresh toppings and show when to freeze and defrost. Review missing storage guidance.
- Carry sugar, saturated fat and micronutrients by component from source foods through logging and diary totals. Until component values are available, do not infer them from calories. Verify fibre and salt after rounding.
- Test accessibility, all active locales and loading failures. Show why a filter leaves no candidates and let the user adjust it. Never silently relax dietary exclusions.

## Personalisation and cooking

- Add optional swap reasons for taste, time, missing ingredients, cost, difficulty and repetition. Keep temporary reasons separate from durable dislikes. Support undo, reset, deletion, and a way to turn off learning. Score actual cooking and logging separately from a dish merely appearing in the plan.
- Add per-meal household sizes, workday versus weekend prep limits, active time, repetition tolerance and chosen batch length. Make equipment lists editable and explain substitutions.
- Add ingredient swaps with checked equivalents, recalculated quantities, nutrition, allergens, steps and shopping deltas. Keep an existing plan unchanged until the user accepts.
- Review gaps by diet, region and meal type. Prioritise high-protein and high-energy portions, quick meals and keto breakfasts and lunches. Validate culinary feasibility and both languages before publishing new recipes.

## Pantry, shopping and coach

- Accept pantry ingredients, units, quantities, opened packs and dates. Match to the catalogue and ask about ambiguous foods. Prefer recipes that use leftovers. Deduct stock once after confirmed cooking, allow correction and carry forward remaining packs.
- Estimate costs from region, currency, pack sizes, price dates and user-entered prices. Show separate per-portion cost and cash needed at checkout. Report unknown prices. Offer weekly and per-serving caps without silently inventing prices.
- Let the coach preview a faster meal, alternative side, workout-related adjustment or a full shopping week with exclusions. Use the same deterministic planner and nutrient data. Show the difference in portions and shopping before saving. Keep the original plan recoverable.
- Show a daily summary, the next meal, preparation time, adjusted macros, a short reason and direct actions to view, log and swap. Keep workout fuel separate and count it once. Test a rescheduled ride, a skipped session and food already logged.
