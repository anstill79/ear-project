import {
  audiogramData,
  BC_R,
  BC_L,
  BC_R_M,
  BC_L_M,
  AidedSymbol_R,
  AidedSymbol_L,
  AidedNR_Symbol_R,
  AidedNR_Symbol_L,
  AIDED_COLORS,
  AIDED_NR_ALPHA,
  drawAidedSymbol,
} from "./dataAndImages.js";

import { updateCharts, options_R, options_L } from "./audiogram.js";

export let acPointSize = 10;
export let bcPointSize = 10;
export let aidedPointSize = 10;

export function adjustAllACpointSizes() {
  let desiredPointSize = ac_point_size_slider.value;
  if (!desiredPointSize) {
    return;
  }
  const ACpointSizeMap = {
    "-2": 4,
    "-1": 8,
    0: 10,
    1: 12,
    2: 15,
  };

  acPointSize = ACpointSizeMap[desiredPointSize];

  audiogramData.pointSize_AC_R = audiogramData.pointSize_AC_R.map((size) => {
    if (size > 0) {
      return ACpointSizeMap[desiredPointSize];
    }
    return size;
  });
  audiogramData.pointSize_AC_L = audiogramData.pointSize_AC_L.map((size) => {
    if (size > 0) {
      return ACpointSizeMap[desiredPointSize];
    }
    return size;
  });
  audiogramData.pointSize_hover_AC_R = audiogramData.pointSize_hover_AC_R.map(
    (size) => {
      if (size > 0) {
        return ACpointSizeMap[desiredPointSize];
      }
      return size;
    }
  );
  audiogramData.pointSize_hover_AC_L = audiogramData.pointSize_hover_AC_L.map(
    (size) => {
      if (size > 0) {
        return ACpointSizeMap[desiredPointSize];
      }
      return size;
    }
  );
  audiogramData.pointSize_NR_BC_R = audiogramData.pointSize_NR_BC_R.map(
    (size) => {
      if (size > 0) {
        return ACpointSizeMap[desiredPointSize];
      }
      return size;
    }
  );
  audiogramData.pointSize_NR_BC_L = audiogramData.pointSize_NR_BC_L.map(
    (size) => {
      if (size > 0) {
        return ACpointSizeMap[desiredPointSize];
      }
      return size;
    }
  );
  audiogramData.pointSize_NR_R = audiogramData.pointSize_NR_R.map((size) => {
    if (size > 0) {
      return ACpointSizeMap[desiredPointSize];
    }
    return size;
  });
  audiogramData.pointSize_NR_L = audiogramData.pointSize_NR_L.map((size) => {
    if (size > 0) {
      return ACpointSizeMap[desiredPointSize];
    }
    return size;
  });

  options_R.data.datasets[0].pointRadius = audiogramData.pointSize_AC_R;
  //bc point sizes, set directly since there is no pointSize_BC_R in audiogramData
  const rBCradius = options_R.data.datasets[1].pointRadius;
  options_R.data.datasets[1].pointRadius = rBCradius.map((size) => {
    if (size > 0) {
      return ACpointSizeMap[desiredPointSize];
    }
    return size;
  });
  options_R.data.datasets[3].pointRadius = audiogramData.pointSize_NR_R;

  options_L.data.datasets[0].pointRadius = audiogramData.pointSize_AC_L;
  const lBCradius = options_L.data.datasets[1].pointRadius;
  options_L.data.datasets[1].pointRadius = lBCradius.map((size) => {
    if (size > 0) {
      return ACpointSizeMap[desiredPointSize];
    }
    return size;
  });
  options_L.data.datasets[3].pointRadius = audiogramData.pointSize_NR_L;

  options_R.data.datasets[0].pointHoverRadius =
    audiogramData.pointSize_hover_AC_R;
  options_L.data.datasets[0].pointHoverRadius =
    audiogramData.pointSize_hover_AC_L;

  updateCharts();
}

export function adjustAllBCpointSizes() {
  let desiredPointSize = bc_point_size_slider.value;
  if (!desiredPointSize) {
    return;
  }
  const BCpointSizeMap = {
    "-2": [30, 10],
    "-1": [35, 15],
    0: [40, 20],
    1: [45, 25],
    2: [50, 30],
  };

  bcPointSize = BCpointSizeMap[desiredPointSize];

  // [width, height]: the BC images are twice as wide as they are tall
  const [width, height] = BCpointSizeMap[desiredPointSize];
  for (const img of [BC_R, BC_L, BC_R_M, BC_L_M]) {
    img.width = width;
    img.height = height;
  }
  updateCharts();
}

export function adjustAllAidedPointSizes() {
  let desiredPointSize = aided_point_size_slider.value;
  if (!desiredPointSize && desiredPointSize !== "0") {
    return;
  }
  // Font size in px; each canvas is sized to fit its glyph
  const AidedFontSize = { "-2": 10, "-1": 12, 0: 14, 1: 17, 2: 20 };
  const fontSize = AidedFontSize[desiredPointSize];

  drawAidedSymbol(AidedSymbol_R, AIDED_COLORS.R, fontSize);
  drawAidedSymbol(AidedSymbol_L, AIDED_COLORS.L, fontSize);
  drawAidedSymbol(AidedNR_Symbol_R, AIDED_COLORS.R, fontSize, AIDED_NR_ALPHA);
  drawAidedSymbol(AidedNR_Symbol_L, AIDED_COLORS.L, fontSize, AIDED_NR_ALPHA);

  updateCharts();
}
