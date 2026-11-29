/** MediaPipe Face Mesh landmark index groups (478-point topology). */

/** Face silhouette, clockwise from the forehead top. */
export const FACE_OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150,
  136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
]

export const LIPS_OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
export const EYE_A = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246]
export const EYE_B = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466]
export const BROW_A = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46]
export const BROW_B = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]
export const IRIS_CENTERS = [468, 473]

/** Points with a stable meaning used for pose/scale alignment. */
export const STABLE = [33, 133, 263, 362, 168, 6, 197, 195, 5, 4, 1, 61, 291, 0, 17, 152, 234, 454, 10]
