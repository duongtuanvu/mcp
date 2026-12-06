# Compact lesson layout
The four premium game screens share the content-sized question/action dock. The city hub and tutorial are not changed.
- Portrait: dock uses its natural height, capped at 46% of the available lesson body (55% on short screens). Overflow scrolls; no question text or choice is truncated. The scene occupies the remainder.
- Four choices of up to five characters can fit in one row on phones >=350px wide, with letter and gesture mapping retained. Longer choices keep two columns or one column.
- Short landscape phones and rotated TV fallback use a side-by-side scene and dock. Desktop/TV landscape uses a compact bottom dock.
- Camera preview, gesture selection, hold indicators, speaker, hint/50:50, answer order, rewards and game commands are unchanged.
- QA: test 320/375/390/430 portrait, 667x375 landscape, 1920x1080 TV, long questions and four long options, camera off/on/error, body and finger gestures, attack/reward, seven dance pads, driving and builder. Verify all controls reachable when the dock scrolls and that WebGL resizes without covering HUD.

Short prompts without tags share a header row with the speaker and lifelines; longer prompts retain the expanded row layout.
