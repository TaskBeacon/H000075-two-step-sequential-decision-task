# Assets

`generate_cards.mjs` creates the abstract first- and second-stage card sets plus
the reward coin. Practice cards use distinct symbols. SVG sources and PNG
runtime assets are kept together so local and web implementations share the
same visual specification.

Regenerate with:

```powershell
$env:SHARP_PATH = "C:\path\to\node_modules\sharp"
node assets/generate_cards.mjs
```
