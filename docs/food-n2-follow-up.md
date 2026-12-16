# Food N.2 • Close testers

Only use the separate Food branch and the N.2 build option. Leave the regular App Store build and public feature settings untouched. Check the Close testers group and the account allowlist separately before distributing. The build identifier selects the client track and cannot authorize an account. No image generation is needed to run the tests.

## Reproduce the catalogue checks

Use a private working copy with the ingredient data available. Keep the source, built pack and all recipe text outside the public repository.

    node scripts/build-recipes.mjs src/private/recipes.json /tmp/food-pack
    node scripts/audit-meal-library.mjs src/private/recipes.json
    node scripts/verify-food-track.mjs /tmp/food-pack
    node --test tests/meal-plan.test.mjs tests/recipes.test.mjs tests/screen-texts.test.mjs

The verifier reads a local pack through an in-memory bucket. It checks localized details, access denial, four dietary patterns, three cooking frequencies, each of the 14 declared allergens, swaps and a large shopping list. It does not verify the accuracy of source allergen labels. Review ingredient records, preparation weights, missing storage advice and any substitutions separately. Check unbound quantities in both languages. Original instructions carry a warning when quantities cannot be safely rescaled. Where nutrient detail is missing, verify that changing the ingredient proportions leaves unsupported values unknown.

## Before distribution

- Run the native simulator checks on the final commit. Install against a compatible test server and rebuilt private pack. Check a regular build, a signed-out user, an unlisted account and an allowed account. Check the older client's food diary too.
- Compare direct cooking, week view, changing servings, swaps, shopping totals and logging on device. Include four people for four days, eight for seven, a midweek start and a failed day fetch. Confirm the list remains unavailable for an incomplete week.
- Check VoiceOver, larger text, both recipe languages and other app locales. Test filters with no results and ensure exclusions survive a swap. Check history opt-out, hiding and restoring dishes. Compare today's suggestion before and after logging and moving a workout. Verify that only logged food counts toward intake.

## Later work

Pantry stock, regional price estimates, ingredient substitutions with recalculated nutrition and interactive coach editing of an entire week are separate features. The screen coach receives a proposed dish separately from foods already eaten.
