# Vietnamese math wording review — bank v9

The exercise library loads the same generated banks as the game. `scripts/build-banks.mjs` builds the topic templates into `public/banks/`; changing the game display alone does not rewrite those questions. The previous wording pass corrected the reported grade-3 cases but left other compressed templates in place.

This pass updates Vietnamese math templates across grades 1–5: multistep stories, money, measurement and clocks, tables/charts, fractions, named line segments, temperature comparisons, map scale, rounding and experimental frequencies. Statements now name the objects, units and groups that the child must compare. Symbol questions explain their legend. Selected explanations include the actual steps and correct object/unit.

Examples:

- A story such as “Lan có 12. Nam tặng đi 8” now repeats the relevant object and specifies whose remaining quantity is requested.
- “A: … | B: …” now identifies the groups, the counted objects, and what each symbol represents. Data rows keep their line breaks in practice, printing and exported PDFs.
- Temperature questions distinguish the highest/lowest reading from the amount of a temperature change.
- Frequency questions explain that A/B are the two faces of a coin; two-round percentage comparisons describe basketball throws.

`BANK_VERSION` and `TARGET_BANK_VERSION` are 9; the service-worker cache is v10. Vietnamese-language subject 3 retains its existing bank version 3. This pass does not change that subject's templates, English question wording, curriculum review flags or D1 schema.

Validation on top of upstream `ab9538560a14a35c4e6cfdb20ecc1a0df8f9c628`:

- 153 tests passed, including independent calculations from displayed table rows, named segments, temperatures and percentage stories.
- All 46,080 Vietnamese/English math questions retain their IDs, mathematical audit data and correct answers relative to that upstream revision. Its minimum-two-box correction is preserved.
- Build validates 60 JSON banks with 62,412 questions, TypeScript, Vite and SEO output.
- The content audit reports no invalid banks, missing explanations or matches for its limited suspect-wording rule. That automated rule is not a comprehensive editorial review.

The generated banks are build artifacts. Rebuild and deploy the approved change for the live library to serve v9.
