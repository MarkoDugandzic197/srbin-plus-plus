// Срце од тачака: зрак иде од темена до темена, а плаво дугме мења брзину куцања.

const int TACAKA = 400;
uint16_t sx[TACAKA], sy[TACAKA];
int brzina = 1;

void tacka(int x, int y) {
  DAC1->DHR12RD = (uint32_t)y << 16 | x;
  delayMicroseconds(3);
}

void naDugme() { brzina = brzina % 3 + 1; }

void setup() {
  Serial.begin(115200);
  analogWriteResolution(12);
  analogWrite(PA4, 2048);
  analogWrite(PA5, 2048);
  pinMode(USER_BTN, INPUT);
  attachInterrupt(digitalPinToInterrupt(USER_BTN), naDugme, RISING);
}

void loop() {
  static int bila = 0;
  if (bila != brzina) Serial.printf("Брзина: %d\n", bila = brzina);
  float v = 70 + 12 * powf(fabsf(sinf(millis() * 0.002f * brzina)), 6);
  for (int i = 0; i < TACAKA; i++) {
    float t = i * (float)TWO_PI / TACAKA, s = sinf(t);
    sx[i] = 2048 + v * 16 * s * s * s;
    sy[i] = 2100 + v * (13 * cosf(t) - 5 * cosf(2 * t) - 2 * cosf(3 * t) - cosf(4 * t));
  }
  for (int krug = 0; krug < 8; krug++)
    for (int i = 0; i < TACAKA; i++) tacka(sx[i], sy[i]);
}
