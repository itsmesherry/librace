// The far mountains, made the way real ones are: the land is pushed up and rivers cut it down (stream power law, solved outward from each river's mouth as in Braun & Willett 2013),
// slopes too steep to stand slide, and rills finish what is too small for the grid. Then one long look round from the road writes what is seen of it into a panorama:
// surface direction, distance, ground cover and how much sky it sees. The game lights that for any hour and weather. Run by ranges.py.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
typedef float F;
#define PI2 6.28318530718f
static F cl(F x, F a, F b) { return x < a ? a : x > b ? b : x; }
static F mix(F a, F b, F t) { return a + (b - a) * t; }
static F sm(F a, F b, F x) { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
static uint32_t hs(int x, int y) { uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u; h = (h ^ h >> 13) * 1274126177u; return h ^ h >> 16; }
static F gr(int x, int y, F a, F b) { F w = (hs(x, y) & 65535) * (PI2 / 65536); return cosf(w) * a + sinf(w) * b; }
static F ns(F x, F y) { int i = (int)floorf(x), j = (int)floorf(y); F a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10); return mix(mix(gr(i, j, a, b), gr(i + 1, j, a - 1, b), u), mix(gr(i, j + 1, a, b - 1), gr(i + 1, j + 1, a - 1, b - 1), u), v) * 1.5f; } // about -1..1
static F fb(F x, F y, int o) { F a = .5f, s = 0, k = 0; for (; o--;) { s += a * ns(x, y); k += a; a *= .5f; x = x * 2.03f + 17.3f; y = y * 2.03f + 9.1f; } return s / k; }
static F rg(F x, F y, int o) { F a = .5f, s = 0, k = 0, w = 1; for (; o--;) { F q = 1 - fabsf(ns(x, y)) * 1.3f; q = q < 0 ? 0 : q * q; s += a * q * w; w = cl(q * 1.6f, 0, 1); k += a; a *= .5f; x = x * 2.07f + 11.7f; y = y * 2.07f + 5.3f; } return s / k; }

typedef struct { const char *name; F size, up, K, steep, soft, tree, snow, eye; int seed; } Look; // metres; up: push against the rivers, steep: angle of repose, soft: how much the soil creeps, tree and snow: their heights
static const Look LOOKS[] = {
  { "pass", 20000, 2.5f, .0100f, .78f, 0, 700, 1020, 95, 3 }, { "coast", 18000, .8f, .0095f, .60f, .8f, 0, 0, 95, 11 }, { "corniche", 18000, 1.0f, .0088f, .74f, .3f, 0, 0, 95, 23 }, { "timber", 16000, .62f, .0100f, .55f, 1.2f, 0, 0, 90, 31 },
  { "salt", 20000, .85f, .0105f, .62f, .2f, 0, 0, 60, 43 }, { "via", 18000, .55f, .0100f, .48f, 1.6f, 0, 0, 90, 57 }, { "ring", 16000, .4f, .0100f, .38f, 2.4f, 0, 0, 70, 61 }, { "mesa", 20000, 0, .0040f, .62f, .1f, 0, 0, 44, 87 },
  { "front", 5120, .62f, .0165f, 1.0f, 1.1f, 0, 0, 0, 71 } }; // the land beside the road, see front()
static const Look *L; static int is(const char *n) { return !strcmp(L->name, n); }
// Canyon country: beds of rock lie flat as they were laid down. Hard ones stand as cliffs, soft ones slump into slopes, and what the rivers have left of the tableland are mesas and buttes.
static F bed(F y) { return fmaxf(fmaxf(sm(146, 152, y) * sm(306, 300, y), sm(338, 342, y) * sm(389, 385, y)), fmaxf(sm(430, 433, y) * sm(470, 464, y), .8f * (sm(74, 76, y) * sm(86, 84, y) + sm(108, 110, y) * sm(119, 117, y)))); } // 1 where the rock holds
static F table(F x, F z) { F r = sqrtf(x * x + z * z), m = fb(x / 2300 + L->seed, z / 2300, 4) + .10f * fb(x / 420, z / 420 + 9, 3) + .30f * sm(3000, 9000, r) - .5f * sm(2400, 1500, r + 500 * fb(x / 900, z / 900 + 4, 2)); 
  F high = m > .23f ? 458 : m > .07f ? 304 : 0; for (int k = 0; k < 11; k++) { F q[4]; for (int b = 0; b < 4; b++) q[b] = (hs(k * 7 + 1, b * 13 + L->seed) & 65535) / 65536.f; F a = (k + .8f * q[0]) * PI2 / 11, R = 1850 + 1250 * q[1], X = x - cosf(a) * R, Z = z - sinf(a) * R, l = 1 + .7f * q[3], c = cosf(q[3] * 9), s = sinf(q[3] * 9), u = (X * c + Z * s) / l, v = X * s - Z * c, d = sqrtf(u * u + v * v) * (1 + .38f * fb(x / 330 + k, z / 330, 3)); if (r > 1420 && d < 310 + 200 * q[2]) high = fmaxf(high, q[2] > .45f ? 458 : 304); } // and those that stand alone in it, nearer by
  return high; } // how high the plain once stood here
// Where the land rises: nothing near the road, nothing over the sea.
static F lift(F x, F z) {
  if (is("front")) { F X = x + 2560, w = z + 2560, k = floorf(w / 2560), Z = w - k * 2560, v = fabsf(fb(X / 1150 + 9 * k, Z / 1150 + 40 * k, 3)), b = fminf(fminf(X, 5120 - X), fminf(Z, 2560 - Z)) + 70 * fb(X / 210, w / 210 + 60, 3); return sm(25, 130, b) * sm(.018f, .10f, v) * cl(.5f + 1.5f * v + .5f * fb(X / 1300 + 3, w / 1300, 2), .15f, 1.3f); } // two pieces of 5 x 2.5 km: winding valley floors, high ground between. Their edges are valleys too, so each repeats without a seam
  F r = sqrtf(x * x + z * z), e = r + 700 * fb(x / 2600 + L->seed, z / 2600, 3), c = x / (r + 1), half = L->size / 2, out = sm(half * .99f, half * .86f, r), v = .5f + .95f * (fb(x / 5200 + 7, z / 5200 + L->seed, 2) * .8f + .5f);
  if (is("mesa")) return table(x, z) > 0;
  if (is("pass")) return sm(1750, 4300, e) * cl(v, .35f, 1.4f) * out;
  if (is("coast")) return sm(1750, 4200, e) * sm(.42f, -.25f, c) * v * out;
  if (is("corniche")) return sm(1700, 3700, e) * sm(.62f, .1f, c) * (z > 0 ? 1 : mix(1, .5f, sm(-.2f, .5f, c))) * v * out;
  if (is("salt")) return sm(2300, 4200, e) * sm(.02f, .3f, fb(x / 4200 + 20, z / 4200 + 20, 2)) * 1.25f * out;
  if (is("timber")) return sm(1450, 3000, e) * v * out;
  return sm(1700, 3600, e) * v * out;
}

typedef struct { F k; int i; } Q; static Q *hp; static int hn;
static void push(F k, int i) { int c = hn++; while (c) { int p = (c - 1) >> 1; if (hp[p].k <= k) break; hp[c] = hp[p]; c = p; } hp[c] = (Q){ k, i }; }
static Q pop(void) { Q t = hp[0], e = hp[--hn]; int c = 0; for (;;) { int d = 2 * c + 1; if (d >= hn) break; if (d + 1 < hn && hp[d + 1].k < hp[d].k) d++; if (hp[d].k >= e.k) break; hp[c] = hp[d]; c = d; } hp[c] = e; return t; }
static F *A; // water: metres squared upstream of each cell
static void erode(F *h, int n, F dx, F dt, int times) {
  int N = n * n, dj[8] = { 1, n, -1, -n, n + 1, n - 1, -n + 1, -n - 1 }; F dd[8] = { 1, 1, 1, 1, 1.41421f, 1.41421f, 1.41421f, 1.41421f };
  F *U = malloc(N * 4), *S = malloc(N * 4), *f = malloc(N * 4); int *rec = malloc(N * 4), *ord = malloc(N * 4); uint8_t *seen = malloc(N); hp = malloc(N * sizeof(Q)); A = realloc(A, N * 4);
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { F x = (i - n / 2) * dx, z = (j - n / 2) * dx; int c = j * n + i; U[c] = i && j && i < n - 1 && j < n - 1 ? lift(x, z) : 0; if (U[c] < .004f) U[c] = 0; F hard = fb(x / 900 + 31, z / 900 + L->seed, 3); S[c] = L->steep * (1 + .45f * hard); }
  for (int t = 0; t < times; t++) {
    int cnt = 0; hn = 0; for (int c = 0; c < N; c++) { seen[c] = U[c] <= 0; if (seen[c]) { h[c] = 0; f[c] = 0; rec[c] = -1; } }
    for (int c = 0; c < N; c++) if (U[c] > 0) for (int k = 0; k < 8; k++) if (U[c + dj[k]] <= 0) { int b = c + dj[k]; if (rec[b] == -1) { rec[b] = -2; push(0, b); } }
    while (hn) { Q q = pop(); int c = q.i; if (U[c] > 0) ord[cnt++] = c; for (int k = 0; k < 8; k++) { int b = c + dj[k]; if (b < 0 || b >= N || seen[b]) continue; seen[b] = 1; f[b] = fmaxf(h[b], q.k + 1e-3f * dx * dd[k]); push(f[b], b); } }
    for (int q = 0; q < cnt; q++) { int c = ord[q], best = -1; F bs = 0; for (int k = 0; k < 8; k++) { int b = c + dj[k]; F s = (f[c] - f[b]) / dd[k]; if (s > 0) { s *= 1 + .35f * ((hs(b, t * 7 + k) & 255) / 255.f); if (s > bs) { bs = s; best = k; } } } rec[c] = best; A[c] = dx * dx; }
    for (int q = cnt; q--;) { int c = ord[q]; if (rec[c] >= 0) { int b = c + dj[rec[c]]; if (U[b] > 0) A[b] += A[c]; } }
    for (int q = 0; q < cnt; q++) { int c = ord[q]; if (rec[c] < 0) continue; int b = c + dj[rec[c]]; F d = dx * dd[rec[c]], hold = is("mesa") ? bed(h[b] + 6) : 0, k = L->K * dt * powf(is("mesa") ? fmaxf(0, A[c] - 2.2e5f) /* in a dry land only gathered water cuts */ : A[c], .47f) / d * (1 - .93f * hold); h[c] = (h[c] + U[c] * L->up * dt + k * h[b]) / (1 + k); F s = (h[c] - h[b]) / d; F top = is("mesa") ? mix(S[c], 7, hold) : S[c] * (.86f + .6f * sm(L->up * 520, L->up * 1250, h[c])); if (s > top) h[c] = h[b] + top * d; } // soil and scree lie flatter than the bare rock above them
    F creep = L->soft * dt / (dx * dx); for (int s = is("front") ? 12 : 1; s-- && creep > 0; creep -= .2f) { F k = fminf(creep, .2f); memcpy(f, h, N * 4); for (int c = n; c < N - n; c++) if (U[c] > 0) h[c] = f[c] + k * (f[c + 1] + f[c - 1] + f[c + n] + f[c - n] - 4 * f[c]); }
  }
  free(U); free(S); free(f); free(rec); free(ord); free(seen); free(hp);
}
static F cub(F a, F b, F c, F d, F t) { return b + .5f * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }
static F at(const F *h, int n, F x, F y) { x = cl(x, 1, n - 3); y = cl(y, 1, n - 3); int i = (int)x, j = (int)y; F u = x - i, v = y - j, r[4]; for (int k = 0; k < 4; k++) { const F *q = h + (j + k - 1) * n + i; r[k] = cub(q[-1], q[0], q[1], q[2], u); } return cub(r[0], r[1], r[2], r[3], v); }
static F bi(const F *h, int n, F x, F y) { x = cl(x, 0, n - 1.01f); y = cl(y, 0, n - 1.01f); int i = (int)x, j = (int)y; F u = x - i, v = y - j; const F *q = h + j * n + i; return mix(mix(q[0], q[1], u), mix(q[n], q[n + 1], u), v); }
static F *twice(F *h, int n, int m, F rough) { F *o = malloc((size_t)m * m * 4); for (int j = 0; j < m; j++) for (int i = 0; i < m; i++) { F v = at(h, n, i * (F)n / m, j * (F)n / m); o[j * m + i] = v > 0 ? v + rough * ns(i * .5f + 3, j * .5f) * sm(0, 60, v) : 0; } free(h); return o; }
// Rills: waves running straight down the slope, each finer set bent by the coarser ones (after Clay John's and Rune Skovbo Johansen's erosion filters).
static F rill(F x, F y, F gx, F gy, F *dx, F *dy) { int i = (int)floorf(x), j = (int)floorf(y); F v = 0, w = 0, ax = 0, ay = 0; for (int b = -1; b <= 2; b++) for (int a = -1; a <= 2; a++) { uint32_t q = hs(i + a, j + b); F px = x - i - a - (q & 255) / 510.f, py = y - j - b - (q >> 8 & 255) / 510.f, d = expf(-2 * (px * px + py * py)), m = (px * -gy + py * gx) * PI2; v += cosf(m) * d; F s = -sinf(m) * d * PI2; ax += s * -gy; ay += s * gx; w += d; } *dx = ax / w; *dy = ay / w; return v / w; }

// The land beside the road: the shape for the game's mesh, 5 m apart, and what is too fine for the mesh as two pictures at 1.25 m: rock, forest, scree, hollows; and which way each bit leans.
// And a patch of forest seen from above, 96 m wide, that repeats: how high in its tree each spot is, which way it leans, and how thick a wood has to be for that tree to stand in it.
static void blur(const F *s, F *o, int w, int h, int rx, int ry) { F *m = malloc((size_t)w * h * 4), *e = malloc((w + 2 * rx + 1) * 4), *a = calloc(w, 4); // a box, wrapped along the road
  for (int j = 0; j < h; j++) { const F *r = s + (size_t)j * w; memcpy(e, r + w - rx, rx * 4); memcpy(e + rx, r, w * 4); memcpy(e + rx + w, r, (rx + 1) * 4); double q = 0; for (int i = 0; i <= 2 * rx; i++) q += e[i]; for (int i = 0; i < w; i++) { m[(size_t)j * w + i] = q / (2 * rx + 1); q += e[i + 2 * rx + 1 > w + 2 * rx ? w + 2 * rx : i + 2 * rx + 1] - e[i]; } }
  for (int j = -ry; j <= ry; j++) { const F *r = m + (size_t)(j < 0 ? 0 : j) * w; for (int i = 0; i < w; i++) a[i] += r[i]; }
  for (int j = 0; j < h; j++) { const F *p = m + (size_t)(j + ry + 1 >= h ? h - 1 : j + ry + 1) * w, *q = m + (size_t)(j - ry < 0 ? 0 : j - ry) * w; for (int i = 0; i < w; i++) { o[(size_t)j * w + i] = a[i] / (2 * ry + 1); a[i] += p[i] - q[i]; } } free(m); free(e); free(a); }
static int front(const char *out) {
  enum { n = 1024, W = 4096, D = 2048, K = 2, G = D / 4, N = W * D }; F *h = calloc(n * n, 4); for (int i = 0; i < n * n; i++) h[i] = 6 * (1 + fb((i % n) / 9.f, (i / n) / 9.f, 4)); erode(h, n, 5, 30, 170);
  uint16_t *mesh = malloc(n * G * K * 2); uint8_t *pic = malloc((size_t)N * 4 * K * 2); F top = 0, *g = malloc(N * 4), *b1 = malloc(N * 4), *b2 = malloc(N * 4), *t = malloc(N * 4); const F s = 1.25f;
  F *wood4 = calloc(n * G * K, 4); for (int k = 0; k < K; k++) { F *wd = wood4 + k * G * n;
    for (int j = 0; j < D; j++) for (int i = 0; i < W; i++) { F x = i / 4.f, y = k * G + j / 4.f, X = i * s, Z = j * s + k * 3000, q = at(h, n, x, y), e = .8f; if (q < .3f) { g[j * W + i] = q; continue; }
      F gx = (at(h, n, x + e, y) - at(h, n, x - e, y)) / (2 * e * 5), gy = (at(h, n, x, y + e) - at(h, n, x, y - e)) / (2 * e * 5), st = sqrtf(gx * gx + gy * gy), size = 78, amp = 10 * sm(.2f, .75f, st) * sm(0, 45, q), add = 0;
      for (int o = 0; o < 4; o++) { F l = sqrtf(gx * gx + gy * gy) + 1e-4f, c = cl(l * 1.6f, 0, 1.35f) / l, ax, ay, r = rill(X / size + 3 * o, Z / size, gx * c, gy * c, &ax, &ay); add += (r - .4f) * amp; gx += ax * amp / size * .8f; gy += ay * amp / size * .8f; amp *= .5f; size *= .5f; }
      F steep = sm(.72f, 1.05f, st + .16f * fb(X / 90, Z / 90, 2)), v = q + add + steep * 13 * (rg(X / 52 + 9, Z / 52, 5) - .45f), l = 13, f = v / l + 1.3f * fb(X / 170, Z / 170 + 5, 2), r = f - floorf(f); // beds of harder rock: a step, a ledge
      g[j * W + i] = fmaxf(.2f, v + steep * .55f * l * (sm(.5f, .95f, r) - r)); }
    blur(g, b1, W, D, 2, 2); for (int j = 0; j < G; j++) for (int i = 0; i < n; i++) { F v = b1[(j * 4) * W + i * 4]; top = fmaxf(top, v); mesh[((k * G + j) * n) + i] = (uint16_t)cl(v * 20, 0, 65535); }
    blur(g, t, W, D, 3, 8); blur(t, b1, W, D, 3, 8); /* about what the mesh can show */ blur(g, t, W, D, 14, 14); blur(t, b2, W, D, 14, 14);
    for (int j = 0; j < D; j++) for (int i = 0; i < W; i++) { int c = j * W + i, a = j * W + (i + 2) % W, b = j * W + (i + W - 2) % W, d = (j > D - 3 ? D - 1 : j + 2) * W + i, e = (j < 2 ? 0 : j - 2) * W + i; F X = i * s, Z = j * s + k * 3000, sx = (g[a] - g[b]) / (4 * s), sy = (g[d] - g[e]) / (4 * s), st = sqrtf(sx * sx + sy * sy), n1 = fb(X / 34, Z / 34, 3), n2 = fb(X / 190 + 40, Z / 190, 3), low = (b2[c] - g[c]) / 6;
      F rock = sm(.92f, 1.24f, st + .24f * n1), scree = (1 - rock) * sm(.60f, .84f, st + .15f * n1) * sm(-.1f, .6f, low + .7f * n2), wood = sm(235, 105, g[c] + 90 * n2) * sm(1.24f, .92f, st + .12f * n1) * sm(-.32f, .16f, n2 + .5f * n1 + .3f * low + .1f) * (1 - .8f * scree); wd[(j / 4) * n + i / 4] += wood / 16;
      uint8_t *o = pic + ((size_t)k * N + c) * 4; o[0] = 255 * rock; o[1] = 255 * wood; o[2] = 255 * scree; o[3] = 255 * cl(.5f - .5f * low, 0, 1); }
    for (int j = 0; j < D; j++) for (int i = 0; i < W; i++) { int a = j * W + (i + 1) % W, b = j * W + (i + W - 1) % W, d = (j > D - 2 ? D - 1 : j + 1) * W + i, e = (j < 1 ? 0 : j - 1) * W + i, c = j * W + i; uint8_t *o = pic + ((size_t)(K + k) * N + c) * 4;
      F x = (g[a] - b1[a] - g[b] + b1[b]) / (2 * s), y = (g[d] - b1[d] - g[e] + b1[e]) / (2 * s); o[0] = 255 * cl(.5f + (g[c] - b1[c]) / 12, 0, 1); o[1] = 255 * cl(.5f - y / 5, 0, 1); o[2] = 0; o[3] = 255 * cl(.5f - x / 5, 0, 1); } }
  char p[512]; FILE *f; snprintf(p, 512, "%s/front.h", out); f = fopen(p, "wb"); fwrite(mesh, 2, n * G * K, f); for (int i = 0; i < n * G * K; i++) { uint8_t b = 255 * cl(wood4[i], 0, 1); fwrite(&b, 1, 1, f); } fclose(f); /* and how thick the forest stands, for planting */ snprintf(p, 512, "%s/front.g", out); f = fopen(p, "wb"); fwrite(pic, 1, (size_t)N * 4 * K * 2, f); fclose(f); fprintf(stderr, "front highest %.0f m\n", top); return 0;
}

static int canopy(const char *out, int fir) {
  enum { M = 1024, C = 17 }; const F ce = 96.f / C, s = 96.f / M; F *h = calloc(M * M, 4), *who = calloc(M * M, 4); uint8_t *o = malloc(M * M * 4);
  for (int j = 0; j < M; j++) for (int i = 0; i < M; i++) { F X = i * s, Z = j * s; int ci = (int)(X / ce), cj = (int)(Z / ce); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { uint32_t u = hs((ci + x + C) % C, (cj + y + C) % C + 100 * fir); F q[5]; for (int b = 0; b < 5; b++) q[b] = (hs(u, b) & 65535) / 65536.f;
      F ox = X - (ci + x + .5f + .75f * (q[0] - .5f)) * ce, oz = Z - (cj + y + .5f + .75f * (q[1] - .5f)) * ce, ra = fir ? 2.5f + 2 * q[2] * q[2] : 2.6f + 2.2f * q[2], w = atan2f(oz, ox), d = sqrtf(ox * ox + oz * oz) / ra; if (d > 1.4f) continue;
      F v; if (fir) { d /= 1 + .16f * sinf(w * (6 + (int)(q[3] * 4)) + q[4] * 6) + .10f * sinf(w * 17 + q[3] * 9); v = d < 1 ? (1 - d) * ra * 2.3f + .5f * sinf(d * 15 + w * 3) * (1 - d) * .5f : 0; } else { d /= 1 + .22f * ns(cosf(w) * 1.6f + q[3] * 40, sinf(w) * 1.6f + q[4] * 40); F top = 0; int bi = (int)floorf(ox / .85f), bj = (int)floorf(oz / .85f); for (int b = -1; b < 2; b++) for (int a = -1; a < 2; a++) { uint32_t e = hs(bi + a + (u & 1023), bj + b); F lx = ox / .85f - bi - a - (e & 255) / 255.f, lz = oz / .85f - bj - b - (e >> 8 & 255) / 255.f; top = fmaxf(top, (1 - (lx * lx + lz * lz) * .8f) * (.7f + .3f * (e >> 16 & 255) / 255.f)); } v = d < 1 ? sqrtf(1 - d * d) * ra * .9f + .62f * fmaxf(0, top) * sqrtf(1 - d * d * d * d) : 0; } /* a crown is a heap of leafy heads */
      if (v > h[j * M + i]) { h[j * M + i] = v; who[j * M + i] = .06f + .9f * q[4]; } } }
  for (int j = 0; j < M; j++) for (int i = 0; i < M; i++) { int c = j * M + i; F x = (h[j * M + (i + 1) % M] - h[j * M + (i + M - 1) % M]) / (2 * s), y = (h[(j + 1) % M * M + i] - h[(j + M - 1) % M * M + i]) / (2 * s); o[c * 4] = 255 * cl(h[c] / (fir ? 8 : 5.5f), 0, 1); o[c * 4 + 1] = 255 * cl(.5f - y / 6, 0, 1); o[c * 4 + 2] = 255 * (h[c] > 0 ? who[c] : 1); o[c * 4 + 3] = 255 * cl(.5f - x / 6, 0, 1); }
  char p[512]; snprintf(p, 512, "%s/%s.g", out, fir ? "firs" : "oaks"); FILE *f = fopen(p, "wb"); fwrite(o, 1, M * M * 4, f); fclose(f); return 0;
}

int main(int c, char **v) {
  if (!strcmp(v[1], "firs") || !strcmp(v[1], "oaks")) return canopy(v[2], v[1][0] == 'f');
  for (size_t i = 0; i < sizeof LOOKS / sizeof *LOOKS; i++) if (!strcmp(LOOKS[i].name, v[1])) L = LOOKS + i;
  if (is("front")) return front(v[2]);
  const int W = 8192, H = 768, M = 4096, big = c > 3 ? atoi(v[3]) : 2048; const F LO = -.05f, HI = L->name[0] == 'p' || is("corniche") ? .51f : .37f; int n = 512; F *h = calloc(n * n, 4);
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) h[j * n + i] = is("mesa") ? table((i - n / 2) * L->size / n, (j - n / 2) * L->size / n) * (1 + .012f * fb(i / 14.f, j / 14.f, 4)) : 30 * (1 + fb(i / 24.f + L->seed, j / 24.f, 5));
  erode(h, n, L->size / n, 40, is("mesa") ? 46 : 160); for (int it = 60; n < big; it = it * 2 / 3) { h = twice(h, n, n * 2, 14 * 512.f / n); n *= 2; erode(h, n, L->size / n, 16, it); fprintf(stderr, "%s %d\n", L->name, n); }
  F *w0 = malloc((size_t)M * M * 4); { F *a = malloc((size_t)n * n * 4); for (int i = 0; i < n * n; i++) a[i] = logf(A[i] + 1); for (int j = 0; j < M; j++) for (int i = 0; i < M; i++) w0[j * M + i] = bi(a, n, i * (F)n / M, j * (F)n / M); free(a); } // the water, kept for screes, trees and snow in the gullies
  // ---- finish: rills and crags ----
  const F dx = L->size / M; F *g = malloc((size_t)M * M * 4);
  for (int j = 0; j < M; j++) for (int i = 0; i < M; i++) { F x = i * (F)n / M, y = j * (F)n / M, q, e = 1.2f, s = L->size / n; if (is("mesa")) { F X = i * dx, Y = j * dx, w = 16 / s; x += w * (rg(X / 95, Y / 95 + 3, 3) - .4f) + .5f * w * ns(X / 27, Y / 27); y += w * (rg(X / 95 + 40, Y / 95, 3) - .4f) + .5f * w * ns(X / 27 + 9, Y / 27); q = bi(h, n, x, y); g[j * M + i] = fmaxf(0, q) + 9 * (1 + fb(X / 700, Y / 700, 4)) + 3 * ns(X / 40, Y / 40) * sm(2, 30, q); continue; } /* buttresses and alcoves */ q = at(h, n, x, y); if (q < 1) { g[j * M + i] = q; continue; }
    F gx = (at(h, n, x + e, y) - at(h, n, x - e, y)) / (2 * e * s), gy = (at(h, n, x, y + e) - at(h, n, x, y - e)) / (2 * e * s), st = sqrtf(gx * gx + gy * gy), X = i * dx, Y = j * dx, amp = 26 * sm(.12f, .6f, st) * sm(0, 90, q) * (L->soft > 1 ? .45f : 1), size = 190, add = 0;
    for (int o = 0; o < 4; o++) { F l = sqrtf(gx * gx + gy * gy) + 1e-4f, k = cl(l * 1.6f, 0, 1.35f) / l, ax, ay, r = rill(X / size + 3 * o, Y / size, gx * k, gy * k, &ax, &ay); add += (r - .4f) * amp; gx += ax * amp / size * .8f; gy += ay * amp / size * .8f; amp *= .5f; size *= .5f; }
    F crag = sm(.62f, 1.15f, st) * (L->soft > 1 ? .3f : 1); g[j * M + i] = fmaxf(.5f, q + add + crag * (34 * (rg(X / 150 + 9, Y / 150, 5) - .45f))); }
  free(h);
  // ---- how much sky each place sees: horizons in sixteen directions, on a coarser grid ----
  const int B = 1024; F *lo = malloc(B * B * 4), *sky = malloc(B * B * 4); for (int j = 0; j < B; j++) for (int i = 0; i < B; i++) { F s = 0; for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) s += g[(j * 4 + b) * M + i * 4 + a]; lo[j * B + i] = s / 16; }
  for (int j = 0; j < B; j++) for (int i = 0; i < B; i++) { F s = 0, h0 = lo[j * B + i] + 4, d = L->size / B; for (int k = 0; k < 16; k++) { F m = 0, a = k * PI2 / 16, ca = cosf(a), sa = sinf(a); for (F r = 1.5f; r < 60; r *= 1.35f) { F t = (bi(lo, B, i + ca * r, j + sa * r) - h0) / (r * d); if (t > m) m = t; } s += 1 / (1 + m * m); } sky[j * B + i] = s / 16; }
  { FILE *f; char p[512]; const int S = 512; uint8_t *o = malloc(S * S); F top = 0; for (int i = 0; i < B * B; i++) top = fmaxf(top, lo[i]); for (int j = 0; j < S; j++) for (int i = 0; i < S; i++) o[j * S + i] = (uint8_t)rintf(cl(fmaxf(fmaxf(lo[(j * 2) * B + i * 2], lo[(j * 2 + 1) * B + i * 2 + 1]), fmaxf(lo[(j * 2 + 1) * B + i * 2], lo[(j * 2) * B + i * 2 + 1])) / 2560, 0, 1) * 255); snprintf(p, 512, "%s/%s.h", v[2], L->name); f = fopen(p, "wb"); fwrite(o, 1, S * S, f); fclose(f); fprintf(stderr, "%s highest %.0f m\n", L->name, top); }
  // ---- the look round: nearest first, each column filled upwards as higher ground shows behind ----
  const int SS = 2; F *acc = calloc((size_t)W * H * 9, 4); const int RH = H * SS, pass = is("pass"), hill = is("coast"), fir = is("timber"), lime = is("corniche"), red = is("mesa"), dry = is("salt") || red;
  for (int X = 0; X < W * SS; X++) { F a = (X + .5f) / (W * SS) * PI2, ca = cosf(a), sa = sinf(a); int row = 0; for (F r = 1300; r < L->size * .497f && row < RH; r += fmaxf(1.2f, r * .0005f)) {
      F px = ca * r, pz = sa * r, gx = px / dx + M / 2, gz = pz / dx + M / 2, q = bi(g, M, gx, gz); if (q < 2 && (hill || lime) /* the sea */ || ((q + 26 - L->eye) / r - LO) / (HI - LO) * RH <= row) continue;
      F e = cl(r / 1304 / dx * .7f, .6f, 3), nx = (bi(g, M, gx - e, gz) - bi(g, M, gx + e, gz)) / (2 * e * dx), nz = (bi(g, M, gx, gz - e) - bi(g, M, gx, gz + e)) / (2 * e * dx), st = sqrtf(nx * nx + nz * nz), wet = q < 2 ? 9 : bi(w0, M, gx, gz), ao = bi(sky, B, gx * B / M, gz * B / M);
      F s1 = fb(px / 420 + 5, pz / 420, 4), s2 = fb(px / 60, pz / 60 + 7, 3), s3 = ns(px / 9, pz / 9), y = q, rock = sm(.80f, 1.12f, st + .2f * s2), gully = sm(8.6f, 11.5f, wet), sn = 0, wood, R, G, Bl, right, top; // ---- what grows or lies here ----
      if (pass) { wood = sm(130, -130, y - L->tree - 260 * s1 - 90 * s2) * sm(1.0f, .78f, st) * sm(.62f, .2f, gully * sm(300, 900, y)); sn = sm(-170, 210, y - L->snow - 260 * s1 + 240 * gully + 150 * (1 - ao)) * sm(1.18f, .84f, st + .25f * s2 - .25f * gully); }
      else wood = dry ? 0 : cl(sm(9.2f, 12, wet) * .9f + sm(-.05f, .45f, s1 * .7f + s2 * .55f + nz * .4f + (fir ? .62f : lime ? .12f : hill ? -.05f : .2f)), 0, 1) * (1 - rock * .9f);
      int tree = 0; if (wood > .02f && r < 6500) { F ce = pass || fir ? 7.5f : 11, tx = px + 24 * ns(px / 57, pz / 57 + 3) + 5 * ns(px / 13, pz / 13 + 8), tz = pz + 24 * ns(px / 57 + 21, pz / 57) + 5 * ns(px / 13 + 6, pz / 13); /* no forest stands in rows */ int ci = (int)floorf(tx / ce), cj = (int)floorf(tz / ce); uint32_t u = hs(ci * 3 + 1, cj * 5 + 2); if ((u & 255) / 255.f < wood * 1.1f) { F ra = ce * (.32f + .15f * (u >> 8 & 255) / 255.f), hi = (pass || fir ? 13 + 11 * (u >> 16 & 255) / 255.f : 6 + 5 * (u >> 16 & 255) / 255.f), ox = tx - (ci + .5f + ((u >> 24) / 255.f - .5f) * .2f) * ce, oz = tz - (cj + .5f + ((u >> 4 & 255) / 255.f - .5f) * .2f) * ce, d = sqrtf(ox * ox + oz * oz) / ra;
          if (d < 1) { F up = pass || fir ? 1 - d : .4f + .6f * sqrtf(1 - d * d); tree = 1; q += hi * up; right = (-ox * sa + oz * ca) / ra * .85f; top = .5f; F t0 = (.32f + .85f * up) * (.8f + .4f * (u >> 12 & 255) / 255.f); R = (pass || fir ? .030f : .046f) * t0; G = (pass || fir ? .046f : .058f) * t0; Bl = .022f * t0; } } }
      F t = (q - L->eye) / r; int to = (int)((t - LO) / (HI - LO) * RH); if (to > RH) to = RH; if (to <= row) continue;
      if (!tree) { { F fx = ns(px / 7, pz / 7), fz = ns(px / 7 + 40, pz / 7 + 9), k = .24f * sm(.6f, 1.1f, st) + .07f; nx += fx * k; nz += fz * k; } F il = 1 / sqrtf(1 + nx * nx + nz * nz); right = (-nx * sa + nz * ca) * il; top = il; // broken stone
        if (pass) { F band = .5f + .5f * sinf(y * .055f + s1 * 5), k = .19f + .055f * s1 + .035f * s3 + .03f * band, scree = sm(.5f, .72f, st), m = 1 - rock; R = mix(k * 1.02f, mix(.115f, .25f, scree), m); G = mix(k, mix(.125f, .245f, scree), m); Bl = mix(k * .985f, mix(.055f, .235f, scree), m); R = mix(R, .80f, sn); G = mix(G, .835f, sn); Bl = mix(Bl, .88f, sn); }
        else if (dry) { F k = .85f + .5f * s1 + .22f * s3 + .18f * sinf(y * .045f + s1 * 6), fan = sm(.42f, .2f, st), scrub = sm(.1f, .5f, s2 + s3 * .4f) * (1 - rock) * .35f; R = mix(mix(.205f, .36f, fan) * k, .13f, scrub); G = mix(mix(.150f, .285f, fan) * k, .125f, scrub); Bl = mix(mix(.115f, .215f, fan) * k, .075f, scrub); }
        else { F k = .85f + .45f * s1 + .2f * s3, q0 = (lime ? .33f : hill ? .23f : .17f) * (.8f + .4f * s2 + .3f * s3 + .14f * sinf(y * .06f + s1 * 4)); R = mix((hill ? .285f : lime ? .165f : .135f) * k, q0 * 1.05f, rock); G = mix((hill ? .215f : lime ? .145f : .140f) * k, q0 * .94f, rock); Bl = mix((hill ? .098f : lime ? .072f : .055f) * k, q0 * .8f, rock); }
        F floor = wood * (r < 6500 ? .9f : 1) * (1 - sn), t0 = r < 6500 ? .55f : .8f + .4f * s3; R = mix(R, .030f * t0, floor); G = mix(G, .043f * t0, floor); Bl = mix(Bl, .021f * t0, floor); } // under the trees, or trees too far off to tell apart
      F un = 1 - .5f * (1 - ao), dist = (logf(r) - logf(1300)) / (logf(10000) - logf(1300)); R *= un; G *= un; Bl *= un;
      for (; row < to; row++) { if (red) { // every row its own bed
          F Y = L->eye + ((row + .5f) / RH * (HI - LO) + LO) * r - 10 + 4 * s1, hd = bed(Y), k = .80f + .30f * s2 + .16f * s3 + .16f * ns(Y / 5.5f, s1 * 3) + .12f * ns(Y / 1.9f, 4 + s1 * 3), face = sm(.9f, 1.8f, st), stain = 1 - .45f * face * sm(.05f, .55f, fb(px / 23, pz / 23 + Y / 260, 3)), scrub = (1 - face) * sm(.0f, .35f, s2 + .5f * s3) * sm(1.0f, .3f, st) * .55f, flat = sm(.30f, .12f, st), pale = sm(420, 436, Y), grey = (1 - hd) * sm(.25f, .8f, .5f + .5f * sinf(Y * .115f + 2 * s1)) * (1 - flat);
          R = mix(mix(.36f, .415f, hd), .39f, flat); G = mix(mix(.158f, .150f, hd), .205f, flat); Bl = mix(mix(.082f, .062f, hd), .100f, flat); R = mix(R, .300f, grey * .6f); G = mix(G, .172f, grey * .6f); Bl = mix(Bl, .120f, grey * .6f); R = mix(R, .47f, pale * .7f); G = mix(G, .29f, pale * .7f); Bl = mix(Bl, .165f, pale * .7f);
          k *= stain * un; R = mix(R * k, .115f, scrub); G = mix(G * k, .105f, scrub); Bl = mix(Bl * k, .052f, scrub); }
        F *o = acc + ((size_t)(row / SS) * W + X / SS) * 9; o[0] += R; o[1] += G; o[2] += Bl; o[3] += right; o[4] += top; o[5] += dist; o[6] += 1; o[7] += ao; } } }
  char p[512]; uint8_t *o = malloc((size_t)W * H * 8), *q = o + (size_t)W * H * 4, tops[256] = { 0 }; // first picture: root of colour, distance. Second: solid or sky, up, light from the sky, sideways
  for (int X = 0; X < W; X++) { F u[8] = { .1f, .1f, .1f, 0, 1, 1, 0, 1 }; for (int Y = 0; Y < H; Y++) { F *s = acc + ((size_t)Y * W + X) * 9, k = s[6]; if (k > 0) { for (int i = 0; i < 8; i++) if (i != 6) u[i] = s[i] / k; int b = X / 32; if (Y * 256 / H + 1 > tops[b]) tops[b] = (uint8_t)fminf(255, Y * 256 / H + 1); }
      size_t c = ((size_t)Y * W + X) * 4; o[c] = 255 * sqrtf(cl(u[0], 0, 1)); o[c + 1] = 255 * sqrtf(cl(u[1], 0, 1)); o[c + 2] = 255 * sqrtf(cl(u[2], 0, 1)); o[c + 3] = 255 * cl(u[5], 0, 1); q[c] = 255 * k / (SS * SS); q[c + 1] = 255 * cl(u[4], 0, 1); q[c + 2] = 255 * u[7]; q[c + 3] = 255 * cl(u[3] * .5f + .5f, 0, 1); } }
  snprintf(p, 512, "%s/%s.g", v[2], L->name); FILE *f = fopen(p, "wb"); fwrite(o, 1, (size_t)W * H * 8, f); fclose(f); snprintf(p, 512, "%s/%s.h", v[2], L->name); f = fopen(p, "ab"); fwrite(tops, 1, 256, f); fclose(f); fprintf(stderr, "%s done, rows %.2f to %.2f\n", L->name, LO, HI); return 0;
}
