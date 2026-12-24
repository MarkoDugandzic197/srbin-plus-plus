// X осцилоскопа је на ножици PA4, а Y на PA5.
// Џојстици су на A0, A1 (леви) и A2, A3 (десни), а дугме Space на D2.

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  analogWriteResolution(12);
  pinMode(D2, INPUT_PULLUP);
}

void loop() {
  int x = analogRead(A0);
  int y = 4095 - analogRead(A1);
  analogWrite(PA4, x);
  analogWrite(PA5, y);
}
