# Static authored question banks (v3)

Source: Monster Math branch feature/monster-math-camera-web, pinned commit d011c2c90ba1cd714543544934fe9a21ac5b4a25, camera-learning/public/question-banks.
All 60 source files are committed verbatim under app/src/main/assets/banks. File key is grade_subject_level.json. No template generation during build or playback.

Current snapshot: 3,150 questions (57 × 50; three grade 3 math banks × 100). This is a starter bank, not the former 30,000 generated questions. Do not multiply or duplicate entries to reach that number. Expand by authoring and reviewing new questions; update bank-info.mjs and the tests as counts change. Curriculum and individual content have not been independently teacher-reviewed.

TV uses the native shuffled four-subject deck. Questions with context keep that context; diagram-v1 renders with Android Canvas. Listening items use on-device English TTS when available and display the English prompt if unavailable. Picture option labels supplement emoji. No cloud generation or fallback to generated questions. Gateway bank counts describe the v3 APK; older v2 APKs retain their own bundled counts until updated.

Validation: cd studytv-gateway && node --test. Android build: cd studytv-poc && gradle :app:assembleDebug. Verify listening, diagrams and remote input on a real TV before promoting the signed release.
