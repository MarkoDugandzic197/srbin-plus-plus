// Леви џојстик вози тачку, десни мења облик фигуре, а Space је увећава.
// X је на ножици PA4, а Y на PA5. Обе ножице су излази DAC-а, без икакве библиотеке.

const int DUGME = D2;
float x = 2048, y = 2048, faza = 0;

// После првог analogWrite DAC ради, па се даље пише право у његов регистар.
inline void tacka(int dx, int dy) {
  DAC1->DHR12RD = (uint32_t)constrain(dy, 0, 4095) << 16 | constrain(dx, 0, 4095);
  delayMicroseconds(4);
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  analogWriteResolution(12);
  analogWrite(PA4, 2048);
  analogWrite(PA5, 2048);
  pinMode(DUGME, INPUT_PULLUP);
  Serial.println("Померај џојстике: WASD и стрелице.");
}

void loop() {
  x = constrain(x + (analogRead(A0) - 2048) / 90.0f, 500, 3595);
  y = constrain(y - (analogRead(A1) - 2048) / 90.0f, 500, 3595);
  float a = 3 + (analogRead(A2) - 2048) / 1024.0f;
  float b = 2 + (analogRead(A3) - 2048) / 1024.0f;
  float r = digitalRead(DUGME) == LOW ? 620 : 380;

  for (int i = 0; i < 500; i++) {
    float t = i * (float)TWO_PI / 500;
    tacka(x + r * sinf(a * t + faza), y + r * sinf(b * t));
  }
  faza += 0.02f;
}
