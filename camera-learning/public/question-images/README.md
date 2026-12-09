# Question image source files

Keep one optional raster image per question at:

`public/question-images/<grade>_<subject>_<level>/<question-id>.<png|jpg|webp>`

Example `public/question-images/3_0_hard/123.webp`, referenced in question ID 123:

```json
"visual": {"format":"image-v1","src":"/question-images/3_0_hard/123.webp","alt":"Mô tả hình minh họa"}
```

Use original or licensed images. Maximum 2 MiB per image; only PNG, JPEG and WebP.
The build validates the path, existence and file signature, and emits content-hashed assets for cache invalidation.
Existing `diagram-v1` questions are rendered directly from structured JSON and do not need image files.
Never include personal information, external URLs or arbitrary SVG/HTML. Use neutral alt text without revealing the answer.
