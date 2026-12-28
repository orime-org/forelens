// The looks ForeLens comes with. `look` is the whole of it, with what places, people and light are like in it: a film's
// style takes from it what is true of every picture (the art-direction skill). The example picture of each (assets/styles/<id>.jpg) was made from it by the model the film's pictures are made with
// (scripts/draw-styles.mjs), so what the user picks is what these words give. `moves` goes into the prompts of clips.
// Names and one line on each are in locales/<code>.json, as `style.<id>` and `style.<id>.about`.
export const STYLE_GROUPS = ['live', 'drawn', 'painted', 'three', 'handmade'] as const
export type StyleGroup = (typeof STYLE_GROUPS)[number]
export interface FilmStyle {
  id: string
  group: StyleGroup
  look: string
  moves: string
}

const REAL = 'Bodies, cloth, hair and water move with their real weight and speed.'
const DRAWN = 'Drawn movement on twos: clear poses, short holds, the line steady from frame to frame; smoke, water and cloth keep to drawn shapes.'
const PUPPET =
  'Stop motion: each pose held for two or three frames, small jumps between them, surfaces trembling a little where hands touched them; nothing blurs.'
const SMOOTH = 'Smooth computer animation: anticipation before each movement and a soft settling after it, hair and cloth following a moment later.'
const PAINTED = 'The painting comes alive sparingly: people and cloth move slowly, the brushwork stays where it is, near and far layers slide past each other.'

export const FILM_STYLES: FilmStyle[] = [
  {
    id: 'natural-drama',
    group: 'live',
    moves: REAL,
    look: 'Live-action contemporary drama. Real people with pores, uneven skin and untidy hair, everyday worn clothes. Only light that is there in the place: a window, a lamp, the sky; soft shadows, faces allowed to fall half into the dark. Muted true-to-life colours, fine grain, 35 mm lens near eye level, shallow focus. No beauty retouching, no glossy advertising light.',
  },
  {
    id: 'seventies-film',
    group: 'live',
    moves: REAL,
    look: 'Live action on 1970s colour film stock. Brown, mustard, olive and faded brick red, creamy highlights, milky lifted blacks, visible grain, a slight glow round lamps and windows. Clothes, cars and furniture of those years. Zoom-lens flatness, warm tungsten indoors. No digital sharpness, no modern teal and orange.',
  },
  {
    id: 'black-and-white-noir',
    group: 'live',
    moves: REAL,
    look: 'Live-action black-and-white crime film of the 1940s. One hard light from the side or through blinds, deep black shadows with sharp edges, wet streets that reflect lamps, smoke hanging in the beam. Faces cut in two by light. Low or tilted camera, silver-grey mid tones, fine grain. The whole picture is black and white: every coat, cat and lamp in it is grey, nothing keeps a colour.',
  },
  {
    id: 'neon-night',
    group: 'live',
    moves: REAL,
    look: 'Live-action big-city night. Neon signs and shop windows are the only light: magenta and cyan on skin from two sides, green fluorescent spill, black sky. Rain on glass and asphalt doubles every light; long lens, far lights melting into round discs. Real skin and fabric. No floating holograms, no chrome robots.',
  },
  {
    id: 'handheld-documentary',
    group: 'live',
    moves: `${REAL} The camera is carried on the shoulder, breathes, and finds its subject a moment late.`,
    look: 'Live-action observational documentary. Found places left as they are, plain daylight or whatever lamp is on, slightly wrong exposure, ordinary faces without make-up. 28 mm lens, close to people, foreground getting in the way, natural unadjusted colours. No staged symmetry, no colour grading that calls attention to itself.',
  },
  {
    id: 'period-epic',
    group: 'live',
    moves: REAL,
    look: 'Live-action historical epic. Hand-woven cloth, leather, bronze and timber with real wear, dust and breath in the air. Low sun or firelight, long shadows, earth colours with one deep dyed colour that marks the leading people. Wide anamorphic picture, tiny people against big land and big gates. No clean costumes, no plastic armour.',
  },
  {
    id: 'giants-in-daylight',
    group: 'live',
    moves: REAL,
    look: 'Live-action daylight fantasy shown as plain fact: one creature or thing, the animal in the picture if there is one, is impossibly large, big as a house, and everything else is ordinary. Real fur, grass, cloth and skin in calm outdoor light, light film grain, 35 mm lens at eye level, the giant cut off by the edge of the picture. People take it calmly. No magic glow, no game graphics, no heavy contrast.',
  },
  {
    id: 'living-light',
    group: 'live',
    moves: 'Slow and weightless: feathers, petals and spores drift, the inner light swells and fades like breath, water keeps running.',
    look: 'Photographic fantasy nature that glows from inside. Damp moss, ferns, shallow water; animals and plants with translucent petals, feathers and fine fibres through which soft amber or pearl light shines on what is near. Dark blue-green surroundings, a little coral. Macro-lens detail, shallow focus. No neon colours, no sparkling particle showers, no plastic.',
  },
  {
    id: 'silent-film',
    group: 'live',
    moves: 'Slightly too quick and a little uneven, as if cranked by hand; gestures large and clear, the picture trembling faintly.',
    look: 'Live-action silent film of the 1920s. The whole picture is black and white: soft grey tones, pale powdered faces with dark-rimmed eyes and painted lips, large readable gestures. Hand-built sets with painted shadows, one strong lamp, corners of the picture falling dark. Orthochromatic softness, fine scratches and grain. No colour, no text cards, no modern lens blur.',
  },

  {
    id: 'modern-anime',
    group: 'drawn',
    moves: DRAWN,
    look: 'Modern Japanese television animation, 2D. Thin clean dark lines, two-step cel shading with a crisp edge, large detailed eyes, small nose and mouth, hair in pointed locks with a band of shine. Painted backgrounds with precise light, high clouds and deep blue shadow. Clear saturated colours. No 3D shading, no sketchy lines.',
  },
  {
    id: 'warm-storybook-cel',
    group: 'drawn',
    moves: DRAWN,
    look: 'Hand-inked cel animation of the late twentieth century, 2D. Dark brown outline of slightly uneven width, flat paint in a small warm palette of ochre, brick, moss and cream, one hard shadow tone. Simple expressive faces with small eyes, natural proportions. Lived-in painted rooms and streets behind, faint film dust. No gradients on people, no gloss.',
  },
  {
    id: 'eastern-cel',
    group: 'drawn',
    moves: DRAWN,
    look: 'Classical Chinese animated film, 2D. Fine even ink outline, flat opaque colours without shading. Long narrow upturned eyes, thin curved brows, oval face with pointed chin, small red mouth, black hair in large smooth masses, robes falling in few long folds. Softly painted landscape behind in dusk violet and maple red. No large anime eyes, no 3D.',
  },
  {
    id: 'midcentury-cel',
    group: 'drawn',
    moves: 'Bouncy drawn movement on ones and twos: squash and stretch, big arcs, curls and skirts swinging after the body.',
    look: 'American cel animation of the 1950s, 2D. People built from generous curves, arched brows, round cheeks, hair in big sculpted waves; thin coloured outline, flat peach, dusty blue, cream and black, one shadow under the chin and fringe. Simplified furniture and patterned fabrics, airbrushed backgrounds. No realistic anatomy, no texture on skin.',
  },
  {
    id: 'bold-silhouette',
    group: 'drawn',
    moves: 'Few strong poses: silhouettes snap from one to the next and hold, layers of scenery slide past each other.',
    look: 'Experimental graphic 2D animation. Everything is a sharp silhouette first: sweeping arcs against hard triangles, bodies stretched or shrunk to extremes, huge against tiny. Flat fields of deep indigo, coral, orange and gold with some dry-brush streaks inside them, nearly no outline, eyes as simple glowing shapes. No realistic detail, no soft shading.',
  },
  {
    id: 'cool-gothic-portrait',
    group: 'drawn',
    moves: DRAWN,
    look: 'Old European hand-drawn animation, 2D, stern and quiet. Faces as if carved: long straight nose, heavy eyelids, reddened nose and cheeks with freckles, unsmiling mouth. Matt surface built from fine pencil hatching, no outline shine. Dark green, wine red, bone white and black, chequered and embroidered cloth, bare branches. No cuteness, no gloss.',
  },
  {
    id: 'three-ink-print',
    group: 'drawn',
    moves: 'Animated prints: on twos, the ink grain changing a little with every drawing, shapes leaving a trail of loose strokes.',
    look: 'Animated risograph print, 2D. Only three inks, fluorescent pink, ultramarine and orange, on cream paper; where they overlap a fourth colour appears. Speckled uneven ink, edges a hair out of register, big areas of bare paper. Shapes cut simply, hardly any outline, faces with two or three marks. No gradients except by grain, no other colours.',
  },
  {
    id: 'painterly-european',
    group: 'drawn',
    moves: DRAWN,
    look: 'European feature animation with a painted finish, 2D. Dark line that swells and thins, faces with large lively eyes, defined noses and pointed chins, bodies lightly caricatured. Volume painted in soft patches of warm light and cool shadow, visible brushwork in wood, wool and leaves. Autumn colours, light falling through windows. No plastic 3D, no flat vector.',
  },
  {
    id: 'eastern-geometry',
    group: 'drawn',
    moves: 'Stately movement: small figures advance in rows, banners and mist drift, the camera glides sideways over layers.',
    look: 'Graphic East Asian epic, 2D. People reduced to trapezoid robes, wide shoulders and tiny feet, faces with two or three strokes. Mountains, gates and trees as clean stacked shapes in mist, each layer paler than the one before it. Pale blue, grey-violet and dawn pink with dark shapes in front, large empty areas. No fine wrinkles, no glossy light.',
  },
  {
    id: 'spiral-legend',
    group: 'drawn',
    moves: 'Flowing drawn movement: waves, wind and hair follow the same curling lines as the ornaments.',
    look: 'Northern island folk legend, 2D. Everything obeys spirals, knots and rings: waves, clouds, hair, hills and carved stones. Flat stacked space like an illuminated page, thick-and-thin outline, round simple faces with dot eyes. Sea green, moss and slate with thin gold lines and one copper red. No perspective tricks, no realistic light.',
  },
  {
    id: 'miniature-garden',
    group: 'drawn',
    moves: 'Small precise movements inside a still, ornate page: a hand, a bird, leaves, water; the frame itself stays.',
    look: 'Animated Persian manuscript miniature, 2D. No vanishing point: near is low, far is high, each part a flat tile of its own. Dense plants, tiles and carpets drawn with a hair-fine brush, thin gold outlines, lapis blue, turquoise, vermilion and rose. Small figures with almond eyes and joined curves of brow, seen from three quarters. No cast shadows, no blur.',
  },
  {
    id: 'rubber-hose-cartoon',
    group: 'drawn',
    moves: 'Everything bounces to a beat, on ones: arms and legs bend like hoses without elbows, objects have faces and dance along.',
    look: 'American cartoon of the early 1930s, 2D. Arms and legs like soft tubes without joints, white gloves, round shoes, big black eyes with a wedge cut out, wide smiles. Even black ink line, flat greys on faintly yellowed film with dust, washed watercolour backgrounds. The whole picture is black and white. No realistic anatomy, no gradients on people, no modern vector shine.',
  },
  {
    id: 'comic-ink',
    group: 'drawn',
    moves: 'Punchy: strong poses held, sudden bursts between them, speed drawn as lines, dots of the print standing still while shapes move.',
    look: 'Printed adventure comic come alive, 2D. Bold black brush lines that swell and taper, solid black shadows with sharp edges, heroic jaws and hands, hatching on cloth. Four flat printing colours with visible dots, slightly out of register, on warm paper. Dramatic low or tilted views. One single scene, no panels, no speech balloons, no lettering, no smooth shading.',
  },
  {
    id: 'few-lines',
    group: 'drawn',
    moves: 'The line draws itself, wobbles gently from drawing to drawing, and what is not needed simply disappears.',
    look: 'Minimal line cartoon, 2D. People and things put down with as few black pen lines as will do, the line loose and slightly shaky, dots for eyes, a stroke for a mouth. White paper everywhere, one single flat colour used on one thing only. Dry humour in the poses. No shading, no texture, no filled background.',
  },
  {
    id: 'pixel-art',
    group: 'drawn',
    moves: 'Sprite movement: a few frames in a loop, whole-pixel steps, no in-between blur; the background scrolls in layers.',
    look: 'Pixel-art animation in the manner of 16-bit games. Large visible square pixels on one strict grid, a palette of a few dozen colours, shading in hard bands and dithering, small people with big heads and clear outlines, tiled scenery in layers. Bright, saturated, crisp. No smooth edges, no blur, no score, bars or lettering of a game.',
  },
  {
    id: 'child-crayon',
    group: 'drawn',
    moves: 'Drawings redrawn for every pose, so everything boils and wobbles; people hop rather than walk.',
    look: "A child's crayon drawing come alive, 2D. Thick waxy strokes pressed hard, scribbled fills that miss the outline, paper showing through. People with big round heads, stick or sausage limbs and wide smiles, houses with smoking chimneys, a sun in the corner, sizes by importance instead of distance. Primary colours. No perspective, no neat lines, no writing.",
  },
  {
    id: 'charcoal',
    group: 'drawn',
    moves: 'Rubbed out and drawn again on the same sheet: movements leave grey ghosts behind them, light opens where the eraser went.',
    look: 'Charcoal drawing animated on one sheet of rough paper, 2D. Deep velvety blacks rubbed into grey, light taken out with an eraser, broken strokes along edges, smudges and dust. Faces heavy and quiet, built from a few planes, much of the picture sunk in darkness. The whole picture is black, grey and paper white. No colour, no clean outline.',
  },
  {
    id: 'woodcut',
    group: 'drawn',
    moves: 'Few, hard changes from print to print; carved lines flicker like fire, black shapes jump rather than glide.',
    look: 'Expressionist woodcut come alive, 2D. Black ink with white lines gouged out by a knife, wood grain in the dark areas, angular faces with hollow cheeks and large eyes, houses and streets leaning. Rays of light as carved wedges. Black and paper white, and one dull red at most. No grey tones, no soft edges, no fine pen lines.',
  },

  {
    id: 'ink-wash',
    group: 'painted',
    moves: 'Ink spreads into the shapes as they move, edges bleed and dry, mist slides over the empty paper.',
    look: 'Chinese ink painting on absorbent paper. Black ink from dense to nearly clear water, forms put down in a few wet strokes, dry split brush for branches and rock. People small and only hinted at, one touch of cinnabar red. Most of the paper left empty as mist, water or sky. No outlines filled with colour, no photographic detail.',
  },
  {
    id: 'graphic-gouache',
    group: 'painted',
    moves: PAINTED,
    look: 'Contemporary picture-book gouache with coloured-pencil marks. Bold flat shapes with hand-cut wobbly edges, thin limbs in oversized clothes, long expressive noses, small eyes. Few pure colours set against each other, orange with green, violet with yellow, on bare warm white paper; dry-brush streaks and pencil hatching. No shading for volume, no childish roundness, no yellowed filter.',
  },
  {
    id: 'flower-romance',
    group: 'painted',
    moves: PAINTED,
    look: 'Romantic botanical illustration in fine gouache and coloured pencil. The picture is filled to its edges with large blossoms and leaves. Slender people with long necks and clear eyes, porcelain skin shading from ivory to peach with flushed cheeks, hair in long waves drawn strand by strand. Cornflower blue, cream, coral and leaf green. No photographic pores, no empty background.',
  },
  {
    id: 'glowing-night-forest',
    group: 'painted',
    moves: 'Nearly still: a curtain of light ripples in the sky, small lights breathe, one tiny figure crosses.',
    look: 'Painted night landscape in which the place is the leading character. Black tree trunks frame the picture, behind them layers of blue, teal and violet fade into the distance under a ribbon of green light in the sky. Tiny luminous mushrooms and flowers, mirror-like water, people and animals very small. Soft digital brush. No daylight colours, no faces in close-up detail.',
  },
  {
    id: 'folk-tale-dusk',
    group: 'painted',
    moves: PAINTED,
    look: 'East European folk painting. People as heavy rounded blocks in shawls and long coats, big noses, lowered eyes, large hands, close together. Cloth covered with tiny printed flowers and dots, each painted by hand. Cold blue-grey marsh, bare willows, wooden bridges, and one warm lantern that colours those who are near. Matt surface with short strokes. No slim beauty, no glossy light.',
  },
  {
    id: 'gold-leaf-screen',
    group: 'painted',
    moves: PAINTED,
    look: 'Decorative mineral-pigment painting on gold leaf, like a folding screen. Ground of squares of gold with soft seams, flowers and leaves in thick granular azurite blue and malachite green, clouds and water as pattern. Figures in profile or three-quarter view, very fine line, pale flat faces, patterned robes. Shallow space, wide calm areas. No perspective depth, no strong shadows.',
  },
  {
    id: 'poster-geometry',
    group: 'painted',
    moves: 'Poster-like: strong held poses, quick changes between them, the big shapes of the room sliding in perspective.',
    look: 'Retro poster gouache. People and rooms folded from straight edges and arcs: slanted brows, narrow eyes, blade-like nose, wide collars; chequered floors, arches and rows of round things in steep perspective. Brick red, petrol, cream and black, dry-brush grain along every edge, no outline. No round cartoon faces, no smooth gradients.',
  },
  {
    id: 'gentle-eastern-tale',
    group: 'painted',
    moves: PAINTED,
    look: 'Gentle Chinese story illustration, painted by hand. Fine brown line with soft watery fills, slim figures with long narrow eyes in layered flowing robes, plump animals. Bamboo, paper lanterns, tea things and blossom drawn with affection in front, pale blue mountains and mist behind. White, sage, light orange and clear blue, much air. No heavy black, no 3D look.',
  },
  {
    id: 'moonlit-fine-line',
    group: 'painted',
    moves: 'Very slow: veils and sleeves drift, ripples widen, the moon and lamps hardly flicker.',
    look: 'Chinese fine-line painting of a night by the water. Every fold and strand drawn with one thin even line, thin washes laid over each other, gauze through which water and stone still show. Whole picture in grey-blue and blue-green, white cloth as the brightest thing, a few small warm lamps and windows. Far shores paler than near rails. No bright colours, no thick paint.',
  },
  {
    id: 'backlit-fable',
    group: 'painted',
    moves: PAINTED,
    look: 'Luminous painted fable. Strong golden light from behind draws a bright rim round hair, fur, antlers and leaves, while the sides turned to us sink into blue-green shade. Loose bundled brushstrokes in the light, melted edges in the dark. Small round-faced people next to large gentle animals, floating pollen. No hard outline, no photographic fur, no neon.',
  },
  {
    id: 'summer-meadow',
    group: 'painted',
    moves: PAINTED,
    look: 'Bright summer gouache. Cobalt sky with towering white clouds, a slope of grass and countless flowers set down as opaque dabs, dense in front and simple far off. People and animals small, light-clothed, held by a thin line, simple calm faces. Clean blue, leaf green, lemon and lilac, sharp noon light with violet shadow. No haze, no brown tones, no soft airbrush.',
  },
  {
    id: 'thick-oil',
    group: 'painted',
    moves: 'Painted anew for every drawing, on twos: strokes shift and shimmer along the shapes while the masses stay in place.',
    look: 'Thick oil painting come alive. Ridges of paint put on with knife and broad brush, following the shapes: long flat slabs in the sky, short dabs on faces and leaves, canvas showing in thin places. Glowing complementary colours, blue shade against orange light, dark warm browns. Faces built from a few confident strokes. No smooth blending, no outline, no photographic detail.',
  },
  {
    id: 'clear-watercolour',
    group: 'painted',
    moves: 'Colour runs into the shapes and dries as they move, edges bloom, the white of the paper breathes.',
    look: 'Transparent watercolour with a light pencil line. Thin clear washes over white paper, colours running into each other while wet, hard dried edges and blooms, small sparkles of paper left out for light. Loose, unfinished towards the rim of the picture. Gentle faces with few details, soft blush. Cool grey-blue shade, warm yellow light. No opaque paint, no black outline, no digital gradients.',
  },
  {
    id: 'soft-pastel',
    group: 'painted',
    moves: 'Slow and hushed: colours drift like dust, light moves over still shapes, people make small quiet movements.',
    look: 'Soft chalk pastel on toned paper. Powdery strokes laid beside each other and half rubbed, so that edges melt; grain of the paper everywhere. Dusk colours, peach, violet, dull rose and smoky blue, with a narrow band of brightest light. Simplified calm shapes, faces with hardly any line. No sharp contour, no gloss, no deep black.',
  },

  {
    id: 'family-3d',
    group: 'three',
    moves: SMOOTH,
    look: 'Rich fairy-tale 3D animation. Rounded faces with large wet eyes, soft noses with light shining through, freckles, thick curls of which single hairs catch the light. Velvet, embroidery, metal and fur each with their own shine. One strong key light, coloured shade, soft background. Full jewel colours. No flat cel shading, no real human skin, no doll-like stiffness.',
  },
  {
    id: 'evening-city-3d',
    group: 'three',
    moves: SMOOTH,
    look: 'Stylised romantic 3D animation for grown-ups. Long limbs, narrow faces with clear cheekbones and nose, small natural eyes, natural warm skin with a faint flush and painted-looking shade. Knitwear, linen and leather visible but simplified. Blue hour in a harbour town: deep blue air, warm windows and lamps, wet stone. No childlike proportions, no photographic skin.',
  },
  {
    id: 'inked-3d',
    group: 'three',
    moves:
      'Solid figures that really turn, moving in clear steps on twos while the camera glides; nothing blurs, faces change at once, hair and cloth follow a moment late; smoke, sparks and water are flat drawings.',
    look: 'Cel-shaded 3D computer animation, as in a modern anime game: plainly 3D models, not a drawing. Round solid heads, sculpted noses and lips, hair modelled as thick separate pointed locks that overlap in depth, folds of cloth modelled, exact perspective. The models are lit with toon shading: two flat tones with one sharp edge between light and shade, a hard bright rim along one side, a thin even dark outline, one hard band of light across the hair. Large clear eyes with bright irises. Rooms and streets are 3D models too, with crisp cast shadows. Bright daylight, clean saturated colours. No pencil or brush texture, no paper, no soft gradients, no plastic gloss, no realistic skin.',
  },
  {
    id: 'eastern-porcelain-3d',
    group: 'three',
    moves: 'Smooth and unhurried: long sleeves and hems float and settle late, steps hardly touch the ground.',
    look: 'Clear, airy East Asian 3D animation. Tall slender figures with small calm porcelain faces, robes of thin layered silk with soft translucency and simple large shapes. High-key light from everywhere, pale blue, white and lilac with a little ink grey or red, floor reflecting like still water, almost empty background. No heavy armour, no dark shadows, no busy ornament.',
  },
  {
    id: 'gothic-porcelain',
    group: 'three',
    moves: 'Restrained: heads turn slowly, eyes move first, heavy cloth hardly stirs, rain and lamp flames do the rest.',
    look: 'Dark gothic 3D animation. Faces like unglazed porcelain, half matt, ivory to peach, narrow jaw, fine nose, large dark brown eyes, a slight sadness. Heavy black wool, velvet and brass, wood panelling, rain on tall windows. Low light with one or two amber lamps, deep shade that still has colour. No dead-white skin, no gore, no bright colours.',
  },
  {
    id: 'moody-toy',
    group: 'three',
    moves: 'Small deadpan movements: a slow blink, a tilt of the big head, long pauses; cloth and clouds are soft and springy.',
    look: 'Designer-toy 3D. Very large round head on a small body, fringe down to the eyes, half-closed flat eyes with grey pupils, tiny nose and mouth, bored look. Matt vinyl skin, thick soft hoodie, chunky shoes. Simple dreamlike setting, such as clouds and a clear sky, soft even light. No big smile, no realistic face, no hard gloss.',
  },

  {
    id: 'felt-puppet',
    group: 'handmade',
    moves: PUPPET,
    look: 'Stop-motion film with sewn and needle-felted puppets. Hair of curly wool, faces of felt with glass-bead eyes and a pressed-in blush, clothes of coarse linen and knitting with visible stitches, clouds and smoke of cotton. Miniature wooden windows, ladders and flowerpots. Soft daylight from one side, real small shadows, shallow focus. No plastic, no computer-made fur.',
  },
  {
    id: 'clay-comedy',
    group: 'handmade',
    moves: PUPPET,
    look: 'Stop-motion clay comedy. Matt modelling clay with fingerprints and tool marks, long triangular nose, bulging round eyes set unevenly, thick brows, thin neck, stiff sculpted hair. Small painted kitchen-like sets of card and wood. Clear flat colours, light blue against orange, soft side light with real contact shadows. No smooth plastic, no pretty faces.',
  },
  {
    id: 'cut-paper',
    group: 'handmade',
    moves: 'Paper puppets: joints turn like hinges, cut-outs slide and tip on twos, paper never bends like cloth.',
    look: 'Animated cut-paper collage. Figures and scenery cut or torn from coloured paper and stacked in layers with gaps, so each throws a small real shadow on the next. Paper fibres, white torn edges, creases, cut-out leaves and stars. Faces from a few pasted shapes. Night blue, brick, ochre and cream, light from above. No drawing with lines, no 3D bodies.',
  },
  {
    id: 'theatre-puppet',
    group: 'handmade',
    moves: PUPPET,
    look: 'Miniature puppet film with sculpted figures. Tall slim puppets with carved noses, thin smiling mouths and rubbed-on blush, glass eyes, real tailored wool, silk and leather in tiny size. Crowded handmade sets of wood, hooks, lamps and curtains. Dark navy and brown with one strong red, warm lamplight, strong depth. No round toy faces, no clean digital surfaces.',
  },
  {
    id: 'torn-collage',
    group: 'handmade',
    moves: 'Cut-outs shift, scale and slide over each other in small jumps, torn edges flutter, the photographs themselves stay still.',
    look: 'Surreal collage of cut photographs. A real person, pieces of stone statues, huge petals, sea and sky at wrong sizes, joined along torn white paper edges with visible shadows between the layers. Warm red and skin tones against dark blue, printed-paper texture, some areas in black and white. No seamless blending, no drawn figures.',
  },
  {
    id: 'lamp-silhouette',
    group: 'handmade',
    moves: 'Hinged cut-out figures turn at the joints in clear profile; lamp light flickers, layers of tissue slide behind them.',
    look: 'Silhouette film with cut-out figures over a lamp-lit glass table. People, animals and trees are pure black with lace-fine cut edges, always readable in profile, eyes only a pierced hole. Behind them layers of tissue paper glow in amber, deep blue or green, paler with distance. Ornate frames of leaves and branches. No detail inside the black shapes, no faces from the front, no 3D.',
  },
]

export const styleOf = (id: string | undefined): FilmStyle | undefined => FILM_STYLES.find((s) => s.id === id)
