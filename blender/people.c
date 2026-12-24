// Sixteen bystanders: bodies built from rounded limbs, dressed in folds of cloth and photographed straight on from far away.
// What comes out is colour, which way every spot faces and how much sky it sees, so the game can light them for any hour. Run by people.py: people <who> writes that one's two pictures.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
typedef float F; typedef struct { F x, y, z; } V;
static V v(F x, F y, F z) { V a = {x, y, z}; return a; }
static V add(V a, V b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
static V sub(V a, V b) { return v(a.x - b.x, a.y - b.y, a.z - b.z); }
static V mul(V a, F k) { return v(a.x * k, a.y * k, a.z * k); }
static F dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static F len(V a) { return sqrtf(dot(a, a)); }
static V norm(V a) { return mul(a, 1 / (len(a) + 1e-9f)); }
static F cl(F x, F a, F b) { return x < a ? a : x > b ? b : x; }
static F mix(F a, F b, F t) { return a + (b - a) * t; }
static V mixv(V a, V b, F t) { return add(mul(a, 1 - t), mul(b, t)); }
static F ss(F a, F b, F x) { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
static F smin(F a, F b, F k) { F h = fmaxf(k - fabsf(a - b), 0) / k; return fminf(a, b) - h * h * k * .25f; }
static F hash(int x, int y, int z) { uint32_t h = x * 374761393u + y * 668265263u + z * 2147483647u; h = (h ^ (h >> 13)) * 1274126177u; return ((h ^ (h >> 16)) & 0xffffff) / 16777215.f; }
static F noise(V p) { int i = floorf(p.x), j = floorf(p.y), k = floorf(p.z); F x = p.x - i, y = p.y - j, z = p.z - k; x *= x * (3 - 2 * x); y *= y * (3 - 2 * y); z *= z * (3 - 2 * z);
  #define H(a, b, c) hash(i + a, j + b, k + c)
  return mix(mix(mix(H(0,0,0), H(1,0,0), x), mix(H(0,1,0), H(1,1,0), x), y), mix(mix(H(0,0,1), H(1,0,1), x), mix(H(0,1,1), H(1,1,1), x), y), z); }
static F ell(V p, V c, V r) { V q = sub(p, c), a = v(q.x / r.x, q.y / r.y, q.z / r.z), b = v(a.x / r.x, a.y / r.y, a.z / r.z); F k = len(a), l = len(b); return k * (k - 1) / (l + 1e-6f); }
static F limb(V p, V a, V b, F r1, F r2) { V ab = sub(b, a), ap = sub(p, a); F t = cl(dot(ap, ab) / (dot(ab, ab) + 1e-9f), 0, 1); return len(sub(ap, mul(ab, t))) - mix(r1, r2, t); }
static F box(V p, V c, V h, F r) { V q = sub(p, c); q = v(fabsf(q.x) - h.x + r, fabsf(q.y) - h.y + r, fabsf(q.z) - h.z + r); return len(v(fmaxf(q.x, 0), fmaxf(q.y, 0), fmaxf(q.z, 0))) + fminf(fmaxf(q.x, fmaxf(q.y, q.z)), 0) - r; }

enum { SKIN, TOP, LEGS, HAIR, SHOE, DARK, BROLLY, HAT, CUP };
enum { SHORT, LONG, BUN, SHAVED }; enum { BARE, CAP, BEANIE, HOOD }; enum { NONE, PHONE2, PHONE1, MUG, UMBRELLA, PACK };
typedef struct {
  F h, w, yaw, look;       // height against 1.76 m, build, which way the body and then the head turn
  V a, b, pa, pb;          // hands at the viewer's left and right; which way those elbows point
  F hip, lean, ka, kb, sp; // weight on one leg, chest over it, bend of each knee, feet apart
  F hem, loose; int sleeve, hair, hat, prop, cut;  // where the top ends, how loose; cut: 0 trousers, 1 shorts, 2 skirt
  V top, legs, shoe, hc, hat_c; int skin, style;   // style: 0 plain, 1 open jacket, 2 stripes, 3 print, 4 checks
} P;
#define DOWN {0, -.3f, -1}
static P who[16] = {
  // arms folded
  {1.02f, 1.06f, .25f, .2f, {.10f, 1.225f, .185f}, {-.115f, 1.165f, .20f}, {-1, -.7f, .1f}, {1, -.7f, .1f}, .025f, -.01f, 0, .05f, .05f, .87f, .010f, 1, SHORT, BARE, NONE, 0, {.030f, .042f, .075f}, {.055f, .075f, .115f}, {.16f, .15f, .14f}, {.030f, .019f, .012f}, {0}, 0, 1},
  // hands in the jacket
  {.95f, .90f, -.35f, -.15f, {-.165f, 1.0f, .10f}, {.165f, 1.0f, .10f}, {-1, .1f, -.6f}, {1, .1f, -.6f}, -.03f, .012f, .07f, 0, .02f, .80f, .014f, 1, LONG, BARE, NONE, 0, {.20f, .13f, .065f}, {.020f, .022f, .028f}, {.03f, .03f, .03f}, {.075f, .040f, .018f}, {0}, 1, 1},
  // filming with both hands
  {1.0f, 1.0f, -.12f, 0, {-.075f, 1.52f, .33f}, {.075f, 1.52f, .33f}, {-.8f, -1, 0}, {.8f, -1, 0}, .02f, 0, .02f, .06f, .05f, .90f, .008f, 0, SHORT, CAP, PHONE2, 0, {.40f, .40f, .38f}, {.036f, .048f, .080f}, {.38f, .37f, .36f}, {.05f, .03f, .02f}, {.12f, .022f, .020f}, 1, 3},
  // waving
  {.96f, .92f, .1f, .1f, {-.36f, 1.92f, .06f}, {.17f, 1.02f, .10f}, {-1, -.2f, -.1f}, {1, 0, -.7f}, .03f, .015f, .05f, 0, .03f, .90f, .009f, 0, LONG, BARE, NONE, 0, {.27f, .045f, .035f}, {.10f, .13f, .19f}, {.45f, .44f, .42f}, {.14f, .085f, .035f}, {0}, 0, 2},
  // both arms up
  {1.03f, 1.05f, 0, 0, {-.30f, 1.99f, .08f}, {.32f, 1.95f, .05f}, {-1, -.1f, -.1f}, {1, -.1f, -.1f}, 0, 0, .03f, .03f, .09f, .90f, .010f, 1, SHORT, BEANIE, NONE, 0, {.05f, .10f, .085f}, {.030f, .033f, .040f}, {.05f, .05f, .05f}, {.02f, .014f, .01f}, {.21f, .13f, .03f}, 0, 0},
  // look, there they come
  {1.0f, 1.0f, .5f, .35f, {-.36f, 1.42f, .34f}, {.205f, 1.03f, .05f}, {0, -1, -.2f}, {1, .1f, -.3f}, .03f, .01f, 0, .06f, .04f, .88f, .010f, 1, SHORT, CAP, NONE, 0, {.085f, .090f, .045f}, {.18f, .15f, .10f}, {.09f, .06f, .035f}, {.04f, .025f, .015f}, {.035f, .045f, .05f}, 0, 4},
  // clapping
  {.94f, .94f, -.2f, -.1f, {-.030f, 1.34f, .29f}, {.035f, 1.36f, .29f}, {-1, -.8f, 0}, {1, -.8f, 0}, -.02f, 0, .04f, 0, .03f, .86f, .012f, 1, BUN, BARE, NONE, 0, {.33f, .30f, .24f}, {.045f, .060f, .095f}, {.30f, .29f, .27f}, {.025f, .016f, .011f}, {0}, 2, 1},
  // one hand holding a phone
  {1.01f, .98f, -.3f, -.2f, {-.17f, .99f, .09f}, {.085f, 1.55f, .34f}, {-1, .1f, -.6f}, {1, -1, 0}, -.028f, .01f, .06f, 0, .03f, .84f, .013f, 1, SHORT, BARE, PHONE1, 0, {.10f, .10f, .105f}, {.028f, .030f, .036f}, {.30f, .30f, .29f}, {.10f, .06f, .03f}, {0}, 0, 0},
  // arms at the sides, sunglasses weather
  {1.05f, 1.12f, .15f, .3f, {-.265f, .90f, .05f}, {.262f, .90f, .06f}, {-1, 0, -.6f}, {1, 0, -.6f}, .022f, 0, .02f, .02f, .06f, .89f, .012f, 0, SHAVED, BARE, NONE, 1, {.060f, .105f, .175f}, {.21f, .18f, .13f}, {.12f, .11f, .10f}, {.03f, .022f, .016f}, {0}, 2, 3},
  // hands on hips
  {.97f, .93f, -.1f, .1f, {-.195f, 1.04f, .05f}, {.195f, 1.04f, .05f}, {-1, .1f, -.1f}, {1, .1f, -.1f}, .035f, .012f, .06f, 0, .04f, .93f, .007f, 0, BUN, BARE, NONE, 1, {.36f, .24f, .055f}, {.075f, .100f, .150f}, {.40f, .39f, .38f}, {.05f, .028f, .014f}, {0}, 0, 0},
  // something warm to drink
  {.99f, .97f, .3f, .1f, {-.17f, 1.0f, .09f}, {.085f, 1.30f, .24f}, {-1, .1f, -.6f}, {1, -1, -.1f}, .03f, 0, .05f, 0, .02f, .66f, .016f, 1, LONG, BEANIE, MUG, 0, {.052f, .058f, .066f}, {.022f, .022f, .026f}, {.055f, .035f, .02f}, {.16f, .10f, .05f}, {.30f, .28f, .25f}, 0, 1},
  // a rucksack and folded arms
  {1.0f, .95f, -.4f, -.3f, {.09f, 1.20f, .18f}, {-.10f, 1.15f, .19f}, {-1, -.7f, .1f}, {1, -.7f, .1f}, -.03f, .01f, .07f, 0, .03f, .88f, .010f, 1, SHORT, BARE, PACK, 0, {.21f, .055f, .020f}, {.050f, .052f, .045f}, {.10f, .075f, .05f}, {.013f, .010f, .009f}, {0}, 2, 0},
  // under umbrellas
  {1.0f, 1.0f, .15f, .15f, {-.17f, 1.0f, .09f}, {.150f, 1.24f, .21f}, {-1, .1f, -.6f}, {1, -1, -.2f}, .025f, 0, .04f, 0, .02f, .72f, .016f, 1, SHORT, BARE, UMBRELLA, 0, {.040f, .044f, .052f}, {.025f, .030f, .045f}, {.03f, .025f, .02f}, {.04f, .025f, .015f}, {.018f, .020f, .024f}, 0, 1},
  {.94f, .92f, -.25f, -.1f, {-.030f, 1.24f, .21f}, {.10f, 1.15f, .21f}, {-1, -1, -.1f}, {1, -1, -.1f}, -.03f, .012f, .06f, 0, .02f, .64f, .015f, 1, LONG, BARE, UMBRELLA, 0, {.24f, .16f, .045f}, {.02f, .022f, .03f}, {.04f, .02f, .015f}, {.09f, .05f, .022f}, {.17f, .025f, .025f}, 1, 0},
  // hoods up
  {1.02f, 1.05f, .1f, .1f, {-.17f, 1.0f, .11f}, {.17f, 1.0f, .11f}, {-1, .1f, -.6f}, {1, .1f, -.6f}, .02f, 0, .03f, 0, .05f, .74f, .020f, 1, SHORT, HOOD, NONE, 0, {.055f, .11f, .13f}, {.03f, .032f, .036f}, {.05f, .045f, .04f}, {.03f, .02f, .015f}, {0}, 0, 1},
  {.97f, .98f, -.2f, 0, {.10f, 1.21f, .195f}, {-.11f, 1.155f, .21f}, {-1, -.7f, .1f}, {1, -.7f, .1f}, -.025f, .01f, 0, .05f, .03f, .70f, .019f, 1, SHORT, HOOD, NONE, 0, {.30f, .22f, .02f}, {.034f, .045f, .070f}, {.04f, .04f, .04f}, {.05f, .03f, .02f}, {0}, 2, 0}};
static const V skins[3] = {{.50f, .30f, .215f}, {.34f, .195f, .125f}, {.115f, .062f, .040f}};

static P *q; static V S[2], E[2], Hn[2], hipJ[2], knee[2], foot[2], head; static F hc, hs, bx, bs; // the bones, worked out once
static V bend(V s, V h, V pole, F a, F b) { V d = sub(h, s); F l = cl(len(d), .05f, a + b - .002f); d = norm(d); F x = (a * a - b * b + l * l) / (2 * l), y = sqrtf(fmaxf(a * a - x * x, 0)); pole = sub(pole, mul(d, dot(pole, d))); return add(s, add(mul(d, x), mul(norm(pole), y))); }
static void bones(void) { F w = q->w; S[0] = v(-.178f * w + q->lean, 1.405f, -.005f); S[1] = v(.178f * w + q->lean, 1.405f, -.005f); Hn[0] = q->a; Hn[1] = q->b; E[0] = bend(S[0], q->a, q->pa, .285f, .265f); E[1] = bend(S[1], q->b, q->pb, .285f, .265f);
  F ky[2] = {q->ka, q->kb}; for (int i = 0; i < 2; i++) { F s = i ? 1 : -1; hipJ[i] = v(q->hip + s * .085f, .92f, 0); foot[i] = v(s * (.085f + q->sp + ky[i] * .5f), .085f, -.015f + ky[i] * .6f); knee[i] = v(s * (.09f + q->sp * .5f + ky[i] * .3f) + q->hip * .5f, .50f, .015f + ky[i]); }
  head = v(q->lean * 1.3f, 1.632f, .012f); hc = cosf(q->look); hs = sinf(q->look); }
static F map(V p, int *m) {
  F d = 9, e; int id = 0; F w = q->w, L = q->loose;
  #define ADD(dist, mat) { e = dist; if (e < d) { d = e; id = mat; } }
  // folds: broad ones that hang, creases across the waist, elbows and knees
  F n1 = noise(v(p.x * 15 + 3, p.y * 6.5f, p.z * 15)), n2 = noise(v(p.x * 9, p.y * 34 + 7 * n1, p.z * 9 + 5)), fold = (.5f - fabsf(n1 - .5f) * 2) * .0065f + (.5f - fabsf(noise(v(p.x * 34, p.y * 13, p.z * 34 + 9)) - .5f) * 2) * .0032f;
  { V r = v(q->lean * .8f, 1.305f, 0); F t = ell(p, r, v(.158f * w, .19f, .104f)); t = smin(t, ell(p, v(q->lean * .3f + q->hip * .5f, 1.10f, .004f), v(.142f * w, .20f, .100f)), .08f); t = smin(t, ell(p, v(q->hip, .96f, .003f), v(.152f * w, .15f, .110f)), .07f);
    t = smin(t, limb(p, v(q->lean, 1.475f, -.015f), S[0], .046f, .052f), .05f); t = smin(t, limb(p, v(q->lean, 1.475f, -.015f), S[1], .046f, .052f), .05f);
    if (q->hem < .84f) { F y = cl(p.y, q->hem - .02f, .95f), k = (.95f - y); V c = sub(p, v(q->hip, y, .003f)); F rr = .148f * w + k * .07f, rz = .108f + k * .05f; F a = sqrtf(c.x * c.x / (rr * rr) + c.z * c.z / (rz * rz)); t = smin(t, fmaxf((a - 1) * rz, fabsf(c.y) - .001f), .03f); }
    F waist = expf(-powf((p.y - 1.03f) / .10f, 2)); t -= L + fold * (1 + L * 40) + (n2 - .5f) * .012f * waist; t = fmaxf(t, q->hem - p.y + (n1 - .5f) * .02f); ADD(t * .8f, TOP) }
  for (int i = 0; i < 2; i++) { V s = S[i], el = E[i], h = Hn[i], dir = norm(sub(h, el)); F near = expf(-dot(sub(p, el), sub(p, el)) / .0065f), crease = near * .009f * sinf(p.y * 150 + p.x * 90 + n1 * 9);
    if (q->sleeve) { F a = smin(limb(p, s, el, .054f, .045f), limb(p, el, h, .045f, .034f), .02f) - L * .7f - fold * .7f - crease - (n2 - .5f) * .006f; ADD(a * .8f, TOP) }
    else { ADD((limb(p, s, mixv(s, el, .62f), .058f, .060f) - L * .6f - fold * .5f) * .85f, TOP) ADD(smin(limb(p, s, el, .046f, .039f), limb(p, el, h, .041f, .027f), .015f), SKIN) }
    { V k = add(h, mul(dir, .045f)); F f = smin(ell(p, k, v(.032f, .036f, .032f)), limb(p, k, add(k, mul(dir, .055f)), .024f, .013f), .02f); f = smin(f, limb(p, h, add(h, add(mul(dir, .05f), v(i ? -.035f : .035f, .012f, .01f))), .014f, .010f), .012f); ADD(f, SKIN) } }
  { V c = v(q->hip, .95f, -.002f); F t = ell(p, c, v(.147f * w, .125f, .106f)); for (int i = 0; i < 2; i++) { F kn = expf(-powf((p.y - .50f) / .09f, 2)), an = ss(.24f, .10f, p.y); F f = fold * .8f + kn * .006f * sinf(p.y * 120 + n1 * 8) + an * .007f * sinf(p.y * 105 + n1 * 7);
      if (q->cut == 1) { t = smin(t, fmaxf(limb(p, hipJ[i], knee[i], .090f, .078f) - fold, .56f - p.y), .03f); ADD(smin(limb(p, hipJ[i], knee[i], .075f, .050f), limb(p, knee[i], foot[i], .056f, .034f), .03f), SKIN) }
      else t = smin(t, smin(limb(p, hipJ[i], knee[i], .088f * sqrtf(w), .063f), limb(p, knee[i], foot[i], .062f, .053f), .02f) - f, .025f); }
    if (q->cut != 1) t = fmaxf(t, .035f - p.y); ADD(t * .8f, LEGS) }
  for (int i = 0; i < 2; i++) { F s = i ? 1 : -1; V c = add(foot[i], v(s * .012f, -.042f, .055f)), k = sub(p, c); F co = cosf(s * .25f), si = sinf(s * .25f); k = v(k.x * co - k.z * si, k.y, k.x * si + k.z * co); F t = smin(ell(k, v(0, 0, .02f), v(.044f, .046f, .115f)), ell(k, v(0, .02f, -.045f), v(.038f, .052f, .055f)), .03f); ADD(fmaxf(t, .004f - p.y), SHOE) }
  ADD(limb(p, v(q->lean, 1.44f, -.022f), v(head.x, 1.56f, -.008f), .054f, .050f), SKIN)
  { V k = sub(p, head); k = v(k.x * hc - k.z * hs, k.y, k.x * hs + k.z * hc); // the head has a turn of its own
    F t = ell(k, v(0, .012f, -.006f), v(.073f, .097f, .090f)); t = smin(t, ell(k, v(0, -.052f, .020f), v(.050f, .056f, .060f)), .035f); t = smin(t, limb(k, v(0, .010f, .078f), v(0, -.022f, .092f), .008f, .012f), .014f); t = smin(t, limb(k, v(-.032f, .027f, .070f), v(.032f, .027f, .070f), .010f, .010f), .02f);
    for (int s = -1; s < 2; s += 2) { F ex = len(sub(k, v(s * .030f, .009f, .094f))) - .013f; t = -smin(-t, ex, .012f); t = fminf(t, ell(k, v(s * .075f, -.004f, -.006f), v(.010f, .027f, .017f))); } ADD(t, SKIN)
    F nh = (noise(v(k.x * 60, k.y * 22, k.z * 60)) - .5f) * .012f, open = fminf(.056f + .3f * fabsf(k.x) * (q->hair == LONG ? -1.2f : .3f) - k.y, k.z - (q->hair == LONG ? .030f : .012f)); // no hair over the face
    if (q->hat != HOOD) { F h = ell(k, v(0, .022f, -.012f), q->hair == SHAVED ? v(.076f, .094f, .092f) : v(.083f, .100f, .100f)) + (q->hair == SHAVED ? 0 : nh);
      h = -smin(-h, -open, .012f); if (q->hair == LONG) { h = smin(h, limb(k, v(0, .0f, -.045f), v(0, -.21f, -.05f), .078f, .060f) + nh, .03f); for (int s = -1; s < 2; s += 2) h = smin(h, limb(k, v(s * .068f, .04f, .012f), v(s * .078f, -.19f, .022f), .018f, .024f) + nh, .02f); }
      if (q->hair == BUN) h = smin(h, len(sub(k, v(0, .118f, -.035f))) - .034f + nh, .01f); ADD(h * .8f, HAIR) }
    if (q->hat == CAP) { F h = fmaxf(ell(k, v(0, .038f, -.004f), v(.085f, .078f, .100f)), .036f - k.y); h = fminf(h, ell(k, v(0, .043f, .112f), v(.062f, .007f, .056f))); ADD(h * .8f, HAT) }
    if (q->hat == BEANIE) { F h = fmaxf(ell(k, v(0, .034f, -.008f), v(.088f, .104f, .100f)) + .002f * sinf(atan2f(k.x, k.z) * 60), .026f - k.y); ADD(h * .8f, HAT) }
    if (q->hat == HOOD) { F h = ell(k, v(0, .004f, -.018f), v(.106f, .134f, .116f)) - fold, f = ell(k, v(0, -.010f, .105f), v(.062f, .094f, .105f)); h = -smin(-h, f, .02f); h = smin(h, limb(k, v(0, -.13f, -.02f), v(0, -.17f, -.01f), .085f, .10f), .05f); ADD(h * .8f, TOP) } }
  if (q->prop == PHONE2) ADD(box(p, v(0, 1.575f, .375f), v(.080f, .040f, .005f), .006f), DARK)
  if (q->prop == PHONE1) ADD(box(p, v(.075f, 1.645f, .385f), v(.038f, .080f, .005f), .006f), DARK)
  if (q->prop == MUG) { V k = sub(p, v(.045f, 1.335f, .285f)); ADD(fmaxf(len(v(k.x, 0, k.z)) - .037f - k.y * .1f, fabsf(k.y) - .058f), CUP) }
  if (q->prop == UMBRELLA) { V c = v(q->a.x < -.12f ? .10f : .06f, 1.985f, .06f), k = sub(p, v(c.x, c.y - .40f, c.z)); F th = atan2f(k.z, k.x), rib = fabsf(sinf(th * 4)), r = len(k), sag = .014f * rib * ss(.1f, .5f, len(v(k.x, 0, k.z))); ADD(fmaxf(fabsf(r - .56f + sag) - .003f, .345f + .03f * rib - k.y) * .7f, BROLLY)
    V g = v(q->a.x < -.12f ? q->b.x : .03f, 1.12f, .25f); ADD(limb(p, g, v(c.x, 2.16f, c.z), .007f, .006f), DARK) }
  if (q->prop == PACK) for (int s = -1; s < 2; s += 2) ADD(fmaxf(limb(p, v(s * .105f, 1.44f, .06f), v(s * .115f, 1.10f, .125f), .024f, .020f), -(p.z)), DARK)
  if (m) *m = id; return d;
}
static F at(V p) { return map(p, 0); }
static V paint(V p, V n, int m) { // plain colours, worn and creased
  F a = noise(mul(p, 7)), b = noise(mul(p, 60)), c = noise(mul(p, 230)); V k;
  if (m == SKIN) { k = skins[q->skin]; V h = sub(p, head); h = v(h.x * hc - h.z * hs, h.y, h.x * hs + h.z * hc); if (h.y > -.13f && h.z > 0 && fabsf(h.x) < .1f) { F s = fabsf(h.x);
      F eye = ss(1, .55f, powf((s - .030f) / .016f, 2) + powf((h.y - .009f) / .0085f, 2)), brow = ss(1, .4f, powf((s - .032f) / .021f, 2) + powf((h.y - .028f) / .0055f, 2)), lip = ss(1, .4f, powf(h.x / .024f, 2) + powf((h.y + .048f) / .008f, 2)), chin = ss(-.025f, -.05f, h.y) * (q->hair == LONG || q->hair == BUN ? 0 : 1);
      k = mixv(k, v(k.x * 1.12f, k.y * .82f, k.z * .80f), .5f * ss(.03f, .01f, fabsf(h.y + .018f)) * ss(.01f, .04f, s)); k = mixv(k, mul(q->hc, 1.5f), .28f * chin); k = mixv(k, v(k.x * .85f, k.y * .5f, k.z * .5f), lip * .8f); k = mixv(k, v(.02f, .016f, .014f), eye * .85f); k = mixv(k, q->hc, brow * .75f); } }
  else if (m == TOP) { k = q->top; F s = q->style; if (s == 1 && fabsf(p.x - q->lean * .8f) < .007f && p.z > 0 && p.y < 1.44f && p.y > q->hem) k = mul(k, .35f); if (s == 2 && fmodf(p.y * 24 + .4f * a, 2) > 1.25f) k = v(.42f, .41f, .39f); if (s == 3 && fabsf(p.x - .005f) < .075f && fabsf(p.y - 1.27f) < .065f && p.z > 0 && fmodf((p.y + .01f) * 23, 1) > .38f && b > .22f) k = mixv(k, v(.05f, .06f, .09f), .7f);
    if (s == 4) { F u = fabsf(fmodf((p.x + 2) * 13, 1) - .5f), w = fabsf(fmodf(p.y * 13, 1) - .5f); k = mul(k, (u > .3f ? .62f : 1.1f) * (w > .3f ? .62f : 1.1f)); } if (p.y > 1.455f && s != 1) k = mul(k, .8f); if (q->sleeve == 0) k = mul(k, 1.05f); }
  else if (m == LEGS) { k = q->legs; F t = expf(-powf((fabsf(p.x - q->hip * .6f) - .09f) / .035f, 2)) * ss(.95f, .75f, p.y) * ss(.2f, .4f, p.y); k = mul(k, .85f + .55f * t * (p.z > 0) + .25f * (b - .5f)); if (fabsf(p.y - .985f) < .016f) k = v(.03f, .02f, .014f); }
  else if (m == HAIR) k = mul(q->hc, .7f + 1.1f * noise(v(p.x * 160, p.y * 25, p.z * 160))); else if (m == SHOE) k = p.y < .024f ? v(.36f, .35f, .33f) : q->shoe; else if (m == BROLLY || m == HAT) k = q->hat_c; else if (m == CUP) k = p.y > 1.385f ? v(.05f, .03f, .02f) : v(.46f, .44f, .41f); else k = v(.012f, .012f, .014f);
  return mul(k, .82f + .22f * a + .12f * (b - .5f) + .10f * (c - .5f)); (void)n;
}
#define W 256
#define H 512
#define SS 3
static F C[W * H * 4], N[W * H * 4];
int main(int argc, char **argv) {
  int i = atoi(argv[1]); q = &who[i]; bones(); bx = cosf(q->yaw); bs = sinf(q->yaw);
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { V c = {0}, n = {0}; F ao = 0, hit = 0;
    for (int s = 0; s < SS * SS; s++) { F X = ((x + (s % SS + .5f) / SS) / W - .5f) * 1.10f / q->h, Y = (2.17f - (y + (s / SS + .5f) / SS) / H * 2.20f) / q->h, z = .75f; int m = 0; V p, r; // seen from +z; the body turns, the camera stays
      for (int k = 0; k < 160 && z > -.75f; k++) { p = v(X * bx + z * bs, Y, -X * bs + z * bx); F d = map(p, &m); if (d < .0006f) { hit++;
          F e = .0014f; r = norm(v(at(add(p, v(e, 0, 0))) - at(sub(p, v(e, 0, 0))), at(add(p, v(0, e, 0))) - at(sub(p, v(0, e, 0))), at(add(p, v(0, 0, e))) - at(sub(p, v(0, 0, e)))));
          F o = 0, t = 1; for (int j = 1; j < 7; j++) { F l = .012f * j * j * .55f; o += fmaxf(l - at(add(p, mul(r, l))), 0) / l * t; t *= .78f; } F up = 0; for (int j = 1; j < 6; j++) { F l = .07f * j; up += fmaxf(l - at(add(p, add(mul(r, .02f), v(0, l, l * .35f)))), 0) / l; }
          F a = expf(-o * .62f) * mix(1, .42f, cl(up / 5, 0, 1)) * mix(.55f, 1, ss(-.02f, .35f, p.y)); ao += a; c = add(c, paint(p, r, m)); n = add(n, v(r.x * bx - r.z * bs, r.y, r.x * bs + r.z * bx)); break; }
        z -= fmaxf(d * .75f, .0012f); } }
    F *o = C + (y * W + x) * 4, *u = N + (y * W + x) * 4; if (hit) { o[0] = c.x / hit; o[1] = c.y / hit; o[2] = c.z / hit; n = norm(n); u[0] = n.x * .5f + .5f; u[1] = n.y * .5f + .5f; u[2] = ao / hit; } o[3] = u[3] = hit / (SS * SS); }
  fwrite(C, 4, W * H * 4, stdout); fwrite(N, 4, W * H * 4, stdout); return 0;
}
