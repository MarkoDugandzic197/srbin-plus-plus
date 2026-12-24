#include "main.h"

// Овде иде main.c из CubeMX-а, са HAL иницијализацијом. Делове које CubeMX прави у другим
// датотекама (HAL_..._MspInit, прекиди) емулатор допуњује сам, а можеш и да их додаш дугметом „+“.
// X осцилоскопа је DAC1 канал 1 (PA4), а Y канал 2 (PA5).

DAC_HandleTypeDef hdac1;

int main(void)
{
  HAL_Init();
  SystemClock_Config();

  hdac1.Instance = DAC1;
  HAL_DAC_Init(&hdac1);
  DAC_ChannelConfTypeDef sConfig = {0};
  sConfig.DAC_Trigger = DAC_TRIGGER_NONE;
  sConfig.DAC_OutputBuffer = DAC_OUTPUTBUFFER_ENABLE;
  sConfig.DAC_ConnectOnChipPeripheral = DAC_CHIPCONNECT_EXTERNAL;
  HAL_DAC_ConfigChannel(&hdac1, &sConfig, DAC_CHANNEL_1);
  HAL_DAC_ConfigChannel(&hdac1, &sConfig, DAC_CHANNEL_2);
  HAL_DAC_Start(&hdac1, DAC_CHANNEL_1);
  HAL_DAC_Start(&hdac1, DAC_CHANNEL_2);

  while (1)
  {
    for (int i = 0; i < 4096; i += 16)
    {
      HAL_DAC_SetValue(&hdac1, DAC_CHANNEL_1, DAC_ALIGN_12B_R, i);
      HAL_DAC_SetValue(&hdac1, DAC_CHANNEL_2, DAC_ALIGN_12B_R, 4095 - i);
    }
  }
}
