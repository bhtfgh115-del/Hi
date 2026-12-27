import { FloorPlan, ProjectSettings } from '../types/plan';

export const DEFAULT_SETTINGS: ProjectSettings = {
  unit: 'm',
  gridSize: 0.25,
  snapToGrid: true,
  snapToWalls: true,
  showGrid: true,
  showAutoDims: true,
  showRoomLabels: true,
  showHiddenLines: true,
  autoDimMode: 'outer',
  showRoofs: true,
  showExcavation: false,
  showMep: true,
  defaultWallHeight: 3.0,
  defaultWallThickness: 0.18,
  defaultPartitionThickness: 0.1,
};

export interface TemplateMeta {
  id: string;
  name: string;
  areaLabel: string;
  description: string;
  create: () => FloorPlan;
}

/**
 * 1. Căn hộ 2 phòng ngủ hiện đại (10m x 7.2m = 72m²)
 * Layout:
 *   Top row (y: 0 -> 3.6):
 *     - Phòng ngủ Master (x: 0 -> 4.2, y: 0 -> 3.6) = 15.1m²
 *     - Phòng ngủ 2      (x: 4.2 -> 7.6, y: 0 -> 3.6) = 12.2m²
 *     - Phòng tắm & WC   (x: 7.6 -> 10.0, y: 0 -> 3.6) = 8.6m²
 *   Bottom row (y: 3.6 -> 7.2):
 *     - Phòng khách      (x: 0 -> 4.6, y: 3.6 -> 7.2) = 16.6m²
 *     - Bếp & Phòng ăn   (x: 4.6 -> 8.6, y: 3.6 -> 7.2) = 14.4m²
 *     - Ban công logia   (x: 8.6 -> 10.0, y: 3.6 -> 7.2) = 5.0m²
 */
function createModernApartment2BR(): FloorPlan {
  return {
    id: 'tpl_apartment_2br',
    name: 'Căn hộ 2PN hiện đại',
    description: 'Mặt bằng cải tạo căn hộ 10 × 7.2 m gồm khách, bếp mở, 2 phòng ngủ, WC và ban công.',
    updatedAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS },
    rooms: [
      { id: 'r_master', name: 'Phòng ngủ Master', x: 0, y: 0, width: 4.2, depth: 3.6, floorMaterial: 'oak_wood', floorColor: '#C89F6F', showCeiling: false },
      { id: 'r_bed2', name: 'Phòng ngủ 2', x: 4.2, y: 0, width: 3.4, depth: 3.6, floorMaterial: 'oak_wood', floorColor: '#C89F6F', showCeiling: false },
      { id: 'r_bath', name: 'Phòng tắm & WC', x: 7.6, y: 0, width: 2.4, depth: 3.6, floorMaterial: 'tile_gray', floorColor: '#B8BCC0', showCeiling: false },
      { id: 'r_living', name: 'Phòng khách', x: 0, y: 3.6, width: 4.6, depth: 3.6, floorMaterial: 'tile_cream', floorColor: '#E6DFD3', showCeiling: false },
      { id: 'r_kitchen', name: 'Bếp & Phòng ăn', x: 4.6, y: 3.6, width: 4.0, depth: 3.6, floorMaterial: 'terrazzo', floorColor: '#DDD8D0', showCeiling: false },
      { id: 'r_balcony', name: 'Ban công', x: 8.6, y: 3.6, width: 1.4, depth: 3.6, floorMaterial: 'balcony_deck', floorColor: '#8F6A4A', showCeiling: false },
    ],
    walls: [
      // Outer shell (0.18m)
      { id: 'w_n', x1: 0, y1: 0, x2: 10, y2: 0, thickness: 0.2, height: 3.0, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'w_e_top', x1: 10, y1: 0, x2: 10, y2: 3.6, thickness: 0.2, height: 3.0, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'w_e_bot', x1: 10, y1: 3.6, x2: 10, y2: 7.2, thickness: 0.14, height: 1.1, material: 'concrete', color: '#B8B9BB', isPartition: true },
      { id: 'w_s_bal', x1: 8.6, y1: 7.2, x2: 10, y2: 7.2, thickness: 0.14, height: 1.1, material: 'concrete', color: '#B8B9BB', isPartition: true },
      { id: 'w_s_main', x1: 0, y1: 7.2, x2: 8.6, y2: 7.2, thickness: 0.2, height: 3.0, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'w_w', x1: 0, y1: 0, x2: 0, y2: 7.2, thickness: 0.2, height: 3.0, material: 'plaster_white', color: '#F3F2EE' },

      // Center corridor spine wall (y = 3.6)
      { id: 'w_mid_l', x1: 0, y1: 3.6, x2: 4.2, y2: 3.6, thickness: 0.12, height: 3.0, material: 'plaster_cream', color: '#EDE7DA', isPartition: true },
      { id: 'w_mid_m', x1: 4.2, y1: 3.6, x2: 7.6, y2: 3.6, thickness: 0.12, height: 3.0, material: 'plaster_cream', color: '#EDE7DA', isPartition: true },
      { id: 'w_mid_r', x1: 7.6, y1: 3.6, x2: 10.0, y2: 3.6, thickness: 0.12, height: 3.0, material: 'plaster_white', color: '#F3F2EE', isPartition: true },

      // Interior vertical partitions
      { id: 'w_v1', x1: 4.2, y1: 0, x2: 4.2, y2: 3.6, thickness: 0.12, height: 3.0, material: 'plaster_sage', color: '#D3DDD6', isPartition: true },
      { id: 'w_v2', x1: 7.6, y1: 0, x2: 7.6, y2: 3.6, thickness: 0.12, height: 3.0, material: 'plaster_white', color: '#F3F2EE', isPartition: true },
      { id: 'w_bal_sep', x1: 8.6, y1: 3.6, x2: 8.6, y2: 7.2, thickness: 0.16, height: 3.0, material: 'plaster_white', color: '#F3F2EE' },
    ],
    openings: [
      // Main entrance door on South wall into Living Room
      { id: 'op_main', wallId: 'w_s_main', kind: 'door_double', t: 0.25, width: 1.4, height: 2.25, sillHeight: 0, flipSwing: true, flipHinge: false, openRatio: 0.65, frameColor: '#363C42', leafColor: '#8B6544' },
      // Wide living room window on West wall
      { id: 'op_w_liv', wallId: 'w_w', kind: 'window_wide', t: 0.75, width: 2.2, height: 1.4, sillHeight: 0.85, flipSwing: false, flipHinge: false, openRatio: 0, frameColor: '#2E3540', leafColor: '#B7DCF0' },
      // Master bedroom window on North wall
      { id: 'op_w_master', wallId: 'w_n', kind: 'window_wide', t: 0.21, width: 2.0, height: 1.4, sillHeight: 0.85, flipSwing: false, flipHinge: false, openRatio: 0, frameColor: '#2E3540', leafColor: '#B7DCF0' },
      // Bedroom 2 window on North wall
      { id: 'op_w_bed2', wallId: 'w_n', kind: 'window_std', t: 0.59, width: 1.5, height: 1.3, sillHeight: 0.9, flipSwing: false, flipHinge: false, openRatio: 0, frameColor: '#2E3540', leafColor: '#B7DCF0' },
      // Bathroom high window
      { id: 'op_w_bath', wallId: 'w_n', kind: 'window_std', t: 0.88, width: 0.85, height: 0.7, sillHeight: 1.55, flipSwing: false, flipHinge: false, openRatio: 0, frameColor: '#2E3540', leafColor: '#B7DCF0' },
      // Sliding glass door to balcony
      { id: 'op_bal_slide', wallId: 'w_bal_sep', kind: 'door_sliding', t: 0.5, width: 2.0, height: 2.25, sillHeight: 0, flipSwing: false, flipHinge: false, openRatio: 0.45, frameColor: '#2B313A', leafColor: '#A8D0E6' },
      // Interior doors (open slightly so walkthrough feels natural!)
      { id: 'op_d_master', wallId: 'w_mid_l', kind: 'door_single', t: 0.82, width: 0.9, height: 2.15, sillHeight: 0, flipSwing: true, flipHinge: false, openRatio: 0.85, frameColor: '#4A3B2F', leafColor: '#B88D63' },
      { id: 'op_d_bed2', wallId: 'w_mid_m', kind: 'door_single', t: 0.22, width: 0.9, height: 2.15, sillHeight: 0, flipSwing: true, flipHinge: true, openRatio: 0.85, frameColor: '#4A3B2F', leafColor: '#B88D63' },
      { id: 'op_d_bath', wallId: 'w_mid_r', kind: 'door_single', t: 0.28, width: 0.78, height: 2.15, sillHeight: 0, flipSwing: true, flipHinge: false, openRatio: 0.8, frameColor: '#3E434A', leafColor: '#D6D2CA' },
    ],
    furniture: [
      // Living room
      { id: 'f_rug1', kind: 'rug', name: 'Thảm phòng khách', x: 2.15, y: 5.2, elevation: 0, width: 2.6, depth: 1.8, height: 0.025, rotation: 0, primaryColor: '#D5CDC0', secondaryColor: '#9C9182' },
      { id: 'f_sofa', kind: 'sofa_l', name: 'Sofa góc chữ L', x: 1.55, y: 5.35, elevation: 0, width: 2.5, depth: 1.65, height: 0.82, rotation: 270, primaryColor: '#5B6770', secondaryColor: '#C8A986' },
      { id: 'f_ct', kind: 'coffee_table', name: 'Bàn trà gỗ kính', x: 2.25, y: 5.15, elevation: 0, width: 1.15, depth: 0.62, height: 0.42, rotation: 90, primaryColor: '#9C734B', secondaryColor: '#2E343B' },
      { id: 'f_tv', kind: 'tv_console', name: 'Kệ TV & Tivi 55"', x: 3.7, y: 3.92, elevation: 0, width: 1.9, depth: 0.42, height: 1.25, rotation: 0, primaryColor: '#8B6849', secondaryColor: '#1E232A' },
      { id: 'f_lamp1', kind: 'floor_lamp', name: 'Đèn cây đứng', x: 0.55, y: 4.15, elevation: 0, width: 0.45, depth: 0.45, height: 1.65, rotation: 0, primaryColor: '#F3DFB8', secondaryColor: '#2D323A' },
      { id: 'f_plant1', kind: 'plant_tree', name: 'Cây bàng Singapore', x: 4.15, y: 6.65, elevation: 0, width: 0.68, depth: 0.68, height: 1.75, rotation: 0, primaryColor: '#3E6B42', secondaryColor: '#B97852' },
      { id: 'f_art1', kind: 'wall_art', name: 'Tranh treo phòng khách', x: 0.14, y: 5.3, elevation: 1.35, width: 1.3, depth: 0.05, height: 0.85, rotation: 270, primaryColor: '#D9CBB8', secondaryColor: '#3B424C' },

      // Kitchen & Dining
      { id: 'f_counter', kind: 'kitchen_counter', name: 'Tủ bếp & chậu rửa', x: 7.45, y: 4.02, elevation: 0, width: 2.0, depth: 0.65, height: 0.88, rotation: 0, primaryColor: '#E5E2DC', secondaryColor: '#48505A' },
      { id: 'f_upper', kind: 'kitchen_upper', name: 'Hệ tủ bếp treo', x: 7.45, y: 3.88, elevation: 1.5, width: 1.9, depth: 0.36, height: 0.72, rotation: 0, primaryColor: '#F0EDE7', secondaryColor: '#9C734B' },
      { id: 'f_stove', kind: 'kitchen_stove', name: 'Bếp từ & hút mùi', x: 6.0, y: 4.02, elevation: 0, width: 0.9, depth: 0.65, height: 2.1, rotation: 0, primaryColor: '#E5E2DC', secondaryColor: '#252B33' },
      { id: 'f_fridge', kind: 'fridge', name: 'Tủ lạnh 2 cánh', x: 5.05, y: 4.05, elevation: 0, width: 0.9, depth: 0.7, height: 1.82, rotation: 0, primaryColor: '#8B949E', secondaryColor: '#2B313A' },
      { id: 'f_dining', kind: 'dining_table', name: 'Bộ bàn ăn 6 ghế', x: 6.25, y: 5.95, elevation: 0, width: 1.8, depth: 1.32, height: 0.78, rotation: 0, primaryColor: '#9F754C', secondaryColor: '#49525C' },
      { id: 'f_pend', kind: 'pendant_light', name: 'Đèn thả bàn ăn', x: 6.25, y: 5.95, elevation: 2.1, width: 0.55, depth: 0.55, height: 0.75, rotation: 0, primaryColor: '#F6DFB0', secondaryColor: '#2D3138' },

      // Master bedroom
      { id: 'f_bed1', kind: 'bed_double', name: 'Giường đôi Master', x: 1.95, y: 1.2, elevation: 0, width: 1.8, depth: 2.08, height: 1.05, rotation: 0, primaryColor: '#ECE8E0', secondaryColor: '#6C7D8C' },
      { id: 'f_ns1', kind: 'nightstand', name: 'Tab đầu giường trái', x: 0.72, y: 0.42, elevation: 0, width: 0.5, depth: 0.42, height: 0.55, rotation: 0, primaryColor: '#B3885E', secondaryColor: '#F3DFB8' },
      { id: 'f_ns2', kind: 'nightstand', name: 'Tab đầu giường phải', x: 3.18, y: 0.42, elevation: 0, width: 0.5, depth: 0.42, height: 0.55, rotation: 0, primaryColor: '#B3885E', secondaryColor: '#F3DFB8' },
      { id: 'f_ward1', kind: 'wardrobe_glass', name: 'Tủ áo cánh kính', x: 0.44, y: 2.45, elevation: 0, width: 1.8, depth: 0.58, height: 2.35, rotation: 270, primaryColor: '#3A3F47', secondaryColor: '#8C6E52' },
      { id: 'f_vanity', kind: 'vanity', name: 'Bàn trang điểm', x: 3.82, y: 2.1, elevation: 0, width: 0.95, depth: 0.45, height: 1.38, rotation: 90, primaryColor: '#EDE7DE', secondaryColor: '#A9845B' },
      { id: 'f_ac1', kind: 'air_conditioner', name: 'Điều hòa Master', x: 1.95, y: 0.24, elevation: 2.42, width: 0.92, depth: 0.24, height: 0.3, rotation: 0, primaryColor: '#F2F4F6', secondaryColor: '#C5CBD3' },

      // Bedroom 2
      { id: 'f_bed2', kind: 'bed_single', name: 'Giường đơn', x: 6.72, y: 1.15, elevation: 0, width: 1.25, depth: 2.0, height: 0.95, rotation: 0, primaryColor: '#ECE9E2', secondaryColor: '#5F776B' },
      { id: 'f_desk1', kind: 'desk', name: 'Bàn làm việc & PC', x: 5.05, y: 0.52, elevation: 0, width: 1.3, depth: 0.65, height: 1.25, rotation: 0, primaryColor: '#A98159', secondaryColor: '#282E36' },
      { id: 'f_ochair', kind: 'office_chair', name: 'Ghế xoay văn phòng', x: 5.05, y: 1.18, elevation: 0, width: 0.6, depth: 0.6, height: 1.12, rotation: 180, primaryColor: '#2C333D', secondaryColor: '#9AA3AE' },
      { id: 'f_ward2', kind: 'wardrobe', name: 'Tủ quần áo gỗ', x: 7.18, y: 2.75, elevation: 0, width: 1.4, depth: 0.56, height: 2.2, rotation: 90, primaryColor: '#EAE4DA', secondaryColor: '#8B6846' },

      // Bathroom
      { id: 'f_shower', kind: 'shower_box', name: 'Buồng tắm kính', x: 9.35, y: 0.68, elevation: 0, width: 1.0, depth: 1.0, height: 2.1, rotation: 0, primaryColor: '#B8D9EC', secondaryColor: '#2B313A' },
      { id: 'f_toilet', kind: 'toilet', name: 'Bồn cầu sứ', x: 9.48, y: 1.9, elevation: 0, width: 0.44, depth: 0.68, height: 0.78, rotation: 90, primaryColor: '#F5F6F7', secondaryColor: '#CBD2DA' },
      { id: 'f_sink', kind: 'sink_vanity', name: 'Lavabo tủ gương', x: 8.05, y: 1.2, elevation: 0, width: 0.9, depth: 0.5, height: 1.85, rotation: 270, primaryColor: '#F2F3F4', secondaryColor: '#7C6248' },

      // Balcony
      { id: 'f_bplant1', kind: 'plant_monstera', name: 'Cây ban công 1', x: 9.35, y: 4.35, elevation: 0, width: 0.58, depth: 0.58, height: 1.1, rotation: 0, primaryColor: '#48744A', secondaryColor: '#D6D0C4' },
      { id: 'f_bplant2', kind: 'plant_tree', name: 'Cây ban công 2', x: 9.35, y: 6.45, elevation: 0, width: 0.66, depth: 0.66, height: 1.65, rotation: 0, primaryColor: '#3E6B42', secondaryColor: '#B97852' },
    ],
    dimensions: [
      { id: 'd_top', x1: 0, y1: 0, x2: 10, y2: 0, offset: -0.95 },
      { id: 'd_left', x1: 0, y1: 0, x2: 0, y2: 7.2, offset: 0.95 },
      { id: 'd_r1', x1: 0, y1: 0, x2: 4.2, y2: 0, offset: -0.5 },
      { id: 'd_r2', x1: 4.2, y1: 0, x2: 7.6, y2: 0, offset: -0.5 },
      { id: 'd_r3', x1: 7.6, y1: 0, x2: 10, y2: 0, offset: -0.5 },
    ],
  };
}

/**
 * 2. Nhà phố ống 5 × 13m (65m²) — phổ biến tại Việt Nam
 */
function createVietnameseTownhouse(): FloorPlan {
  return {
    id: 'tpl_townhouse_5x13',
    name: 'Nhà phố 1 trệt 5×13m',
    description: 'Mẫu nhà ống quen thuộc: phòng khách, cầu thang giữa, bếp ăn, phòng ngủ sau và WC.',
    updatedAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS },
    rooms: [
      { id: 'th_liv', name: 'Phòng khách', x: 0, y: 0, width: 5.0, depth: 4.6, floorMaterial: 'marble_white', floorColor: '#EFECE7', showCeiling: false },
      { id: 'th_mid', name: 'Cầu thang & Sảnh', x: 0, y: 4.6, width: 5.0, depth: 2.0, floorMaterial: 'marble_white', floorColor: '#EFECE7', showCeiling: false },
      { id: 'th_kit', name: 'Bếp & Phòng ăn', x: 0, y: 6.6, width: 5.0, depth: 3.4, floorMaterial: 'tile_cream', floorColor: '#E6DFD3', showCeiling: false },
      { id: 'th_bed', name: 'Phòng ngủ tầng trệt', x: 0, y: 10.0, width: 3.4, depth: 3.0, floorMaterial: 'oak_wood', floorColor: '#C89F6F', showCeiling: false },
      { id: 'th_wc', name: 'WC sau', x: 3.4, y: 10.0, width: 1.6, depth: 3.0, floorMaterial: 'tile_gray', floorColor: '#B8BCC0', showCeiling: false },
    ],
    walls: [
      { id: 'th_n', x1: 0, y1: 0, x2: 5, y2: 0, thickness: 0.2, height: 3.4, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'th_e', x1: 5, y1: 0, x2: 5, y2: 13, thickness: 0.2, height: 3.4, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'th_s', x1: 0, y1: 13, x2: 5, y2: 13, thickness: 0.2, height: 3.4, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'th_w', x1: 0, y1: 0, x2: 0, y2: 13, thickness: 0.2, height: 3.4, material: 'plaster_cream', color: '#ECE5D6' },
      { id: 'th_p1', x1: 0, y1: 10.0, x2: 3.4, y2: 10.0, thickness: 0.12, height: 3.4, material: 'plaster_white', color: '#F3F2EE', isPartition: true },
      { id: 'th_p2', x1: 3.4, y1: 10.0, x2: 5.0, y2: 10.0, thickness: 0.12, height: 3.4, material: 'plaster_white', color: '#F3F2EE', isPartition: true },
      { id: 'th_p3', x1: 3.4, y1: 10.0, x2: 3.4, y2: 13.0, thickness: 0.12, height: 3.4, material: 'plaster_white', color: '#F3F2EE', isPartition: true },
    ],
    openings: [
      { id: 'th_op1', wallId: 'th_n', kind: 'door_double', t: 0.45, width: 2.0, height: 2.4, sillHeight: 0, flipSwing: false, flipHinge: false, openRatio: 0.65, frameColor: '#2B313A', leafColor: '#8B6544' },
      { id: 'th_op2', wallId: 'th_s', kind: 'window_std', t: 0.35, width: 1.4, height: 1.2, sillHeight: 0.95, flipSwing: false, flipHinge: false, openRatio: 0, frameColor: '#2E3540', leafColor: '#B7DCF0' },
      { id: 'th_op3', wallId: 'th_p1', kind: 'door_single', t: 0.78, width: 0.85, height: 2.15, sillHeight: 0, flipSwing: false, flipHinge: false, openRatio: 0.85, frameColor: '#4A3B2F', leafColor: '#B88D63' },
      { id: 'th_op4', wallId: 'th_p2', kind: 'door_single', t: 0.45, width: 0.75, height: 2.1, sillHeight: 0, flipSwing: false, flipHinge: true, openRatio: 0.8, frameColor: '#3E434A', leafColor: '#D6D2CA' },
    ],
    furniture: [
      { id: 'th_sofa', kind: 'sofa_3', name: 'Sofa phòng khách', x: 0.82, y: 2.5, elevation: 0, width: 2.2, depth: 0.92, height: 0.84, rotation: 270, primaryColor: '#5B6770', secondaryColor: '#3C322A' },
      { id: 'th_ct', kind: 'coffee_table', name: 'Bàn trà', x: 1.95, y: 2.5, elevation: 0, width: 1.15, depth: 0.6, height: 0.42, rotation: 90, primaryColor: '#9C734B', secondaryColor: '#2E343B' },
      { id: 'th_tv', kind: 'tv_console', name: 'Kệ TV', x: 4.55, y: 2.5, elevation: 0, width: 2.0, depth: 0.42, height: 1.25, rotation: 90, primaryColor: '#8B6849', secondaryColor: '#1E232A' },
      { id: 'th_stairs', kind: 'stairs', name: 'Cầu thang gỗ', x: 0.65, y: 6.1, elevation: 0, width: 1.0, depth: 3.1, height: 3.2, rotation: 0, primaryColor: '#9E744B', secondaryColor: '#292F38' },
      { id: 'th_kit', kind: 'kitchen_counter', name: 'Tủ bếp dưới', x: 4.52, y: 8.2, elevation: 0, width: 2.6, depth: 0.65, height: 0.88, rotation: 90, primaryColor: '#E5E2DC', secondaryColor: '#48505A' },
      { id: 'th_fridge', kind: 'fridge', name: 'Tủ lạnh', x: 4.48, y: 6.45, elevation: 0, width: 0.85, depth: 0.68, height: 1.82, rotation: 90, primaryColor: '#8B949E', secondaryColor: '#2B313A' },
      { id: 'th_din', kind: 'dining_table', name: 'Bộ bàn ăn', x: 2.4, y: 8.25, elevation: 0, width: 1.65, depth: 1.25, height: 0.78, rotation: 90, primaryColor: '#9F754C', secondaryColor: '#49525C' },
      { id: 'th_bed', kind: 'bed_double', name: 'Giường ngủ', x: 1.5, y: 11.75, elevation: 0, width: 1.6, depth: 2.0, height: 1.0, rotation: 180, primaryColor: '#ECE8E0', secondaryColor: '#6C7D8C' },
      { id: 'th_wc_t', kind: 'toilet', name: 'Bồn cầu', x: 4.45, y: 12.25, elevation: 0, width: 0.44, depth: 0.68, height: 0.78, rotation: 180, primaryColor: '#F5F6F7', secondaryColor: '#CBD2DA' },
      { id: 'th_wc_s', kind: 'sink_vanity', name: 'Lavabo', x: 4.55, y: 11.0, elevation: 0, width: 0.8, depth: 0.48, height: 1.8, rotation: 90, primaryColor: '#F2F3F4', secondaryColor: '#7C6248' },
    ],
    dimensions: [
      { id: 'th_d1', x1: 0, y1: 0, x2: 5, y2: 0, offset: -0.75 },
      { id: 'th_d2', x1: 0, y1: 0, x2: 0, y2: 13, offset: 0.8 },
    ],
  };
}

/**
 * 3. Studio mở tối giản (7.6 × 5.0m = 38m²)
 */
function createOpenStudio(): FloorPlan {
  return {
    id: 'tpl_open_studio',
    name: 'Studio mở tối giản',
    description: 'Không gian cải tạo studio 38m² thoáng đãng kết hợp nghỉ ngơi, bếp đảo và góc làm việc.',
    updatedAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS },
    rooms: [
      { id: 'st_main', name: 'Không gian Studio', x: 0, y: 0, width: 5.8, depth: 5.0, floorMaterial: 'oak_wood', floorColor: '#C89F6F', showCeiling: false },
      { id: 'st_wc', name: 'Phòng tắm', x: 5.8, y: 0, width: 1.8, depth: 2.6, floorMaterial: 'tile_gray', floorColor: '#B8BCC0', showCeiling: false },
      { id: 'st_entry', name: 'Sảnh & Bếp', x: 5.8, y: 2.6, width: 1.8, depth: 2.4, floorMaterial: 'terrazzo', floorColor: '#DDD8D0', showCeiling: false },
    ],
    walls: [
      { id: 'st_n', x1: 0, y1: 0, x2: 7.6, y2: 0, thickness: 0.18, height: 3.0, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'st_e', x1: 7.6, y1: 0, x2: 7.6, y2: 5.0, thickness: 0.18, height: 3.0, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'st_s', x1: 0, y1: 5.0, x2: 7.6, y2: 5.0, thickness: 0.18, height: 3.0, material: 'plaster_white', color: '#F3F2EE' },
      { id: 'st_w', x1: 0, y1: 0, x2: 0, y2: 5.0, thickness: 0.18, height: 3.0, material: 'brick_red', color: '#A9614B' },
      { id: 'st_p1', x1: 5.8, y1: 0, x2: 5.8, y2: 2.6, thickness: 0.1, height: 3.0, material: 'plaster_white', color: '#F3F2EE', isPartition: true },
      { id: 'st_p2', x1: 5.8, y1: 2.6, x2: 7.6, y2: 2.6, thickness: 0.1, height: 3.0, material: 'plaster_white', color: '#F3F2EE', isPartition: true },
    ],
    openings: [
      { id: 'st_op1', wallId: 'st_s', kind: 'door_single', t: 0.88, width: 0.9, height: 2.15, sillHeight: 0, flipSwing: true, flipHinge: false, openRatio: 0.65, frameColor: '#363C42', leafColor: '#B88D63' },
      { id: 'st_op2', wallId: 'st_n', kind: 'window_floor', t: 0.35, width: 2.8, height: 2.35, sillHeight: 0.05, flipSwing: false, flipHinge: false, openRatio: 0, frameColor: '#252B33', leafColor: '#A8D0E6' },
      { id: 'st_op3', wallId: 'st_p2', kind: 'door_single', t: 0.45, width: 0.78, height: 2.1, sillHeight: 0, flipSwing: true, flipHinge: false, openRatio: 0.85, frameColor: '#3E434A', leafColor: '#D6D2CA' },
    ],
    furniture: [
      { id: 'st_bed', kind: 'bed_double', name: 'Giường ngủ', x: 1.5, y: 3.7, elevation: 0, width: 1.6, depth: 2.0, height: 1.0, rotation: 180, primaryColor: '#ECE8E0', secondaryColor: '#5F776B' },
      { id: 'st_sofa', kind: 'sofa_3', name: 'Sofa băng', x: 3.6, y: 1.15, elevation: 0, width: 2.0, depth: 0.88, height: 0.82, rotation: 0, primaryColor: '#DDD6C9', secondaryColor: '#7D6A58' },
      { id: 'st_island', kind: 'kitchen_island', name: 'Đảo bếp đá', x: 4.5, y: 3.4, elevation: 0, width: 1.6, depth: 0.8, height: 0.9, rotation: 90, primaryColor: '#4B5561', secondaryColor: '#ECE9E2' },
      { id: 'st_desk', kind: 'desk', name: 'Bàn làm việc', x: 1.15, y: 0.72, elevation: 0, width: 1.35, depth: 0.65, height: 1.25, rotation: 0, primaryColor: '#A98159', secondaryColor: '#282E36' },
      { id: 'st_plant', kind: 'plant_tree', name: 'Cây xanh góc cửa', x: 0.5, y: 1.9, elevation: 0, width: 0.65, depth: 0.65, height: 1.7, rotation: 0, primaryColor: '#3E6B42', secondaryColor: '#B97852' },
      { id: 'st_shower', kind: 'shower_box', name: 'Tắm kính', x: 7.0, y: 0.65, elevation: 0, width: 0.95, depth: 0.95, height: 2.1, rotation: 0, primaryColor: '#B8D9EC', secondaryColor: '#2B313A' },
      { id: 'st_toilet', kind: 'toilet', name: 'Bồn cầu', x: 6.25, y: 1.75, elevation: 0, width: 0.44, depth: 0.68, height: 0.78, rotation: 270, primaryColor: '#F5F6F7', secondaryColor: '#CBD2DA' },
    ],
    dimensions: [
      { id: 'st_d1', x1: 0, y1: 0, x2: 7.6, y2: 0, offset: -0.75 },
      { id: 'st_d2', x1: 0, y1: 0, x2: 0, y2: 5.0, offset: 0.75 },
    ],
  };
}

/**
 * 4. Mặt bằng trống để tự vẽ nhanh từ đầu
 */
function createBlankPlan(): FloorPlan {
  return {
    id: `plan_${Date.now()}`,
    name: 'Mặt bằng mới',
    description: 'Bản vẽ trống sẵn sàng để dựng tường, vách và kéo thả nội thất.',
    updatedAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS },
    rooms: [
      { id: 'blank_r1', name: 'Khu vực chính', x: -4, y: -3, width: 8, depth: 6, floorMaterial: 'tile_cream', floorColor: '#E6DFD3', showCeiling: false },
    ],
    walls: [],
    openings: [],
    furniture: [],
    dimensions: [],
  };
}

export const PLAN_TEMPLATES: TemplateMeta[] = [
  {
    id: 'tpl_apartment_2br',
    name: 'Căn hộ 2PN hiện đại',
    areaLabel: '72 m²',
    description: 'Đầy đủ khách, bếp ăn, 2 phòng ngủ, WC & ban công.',
    create: createModernApartment2BR,
  },
  {
    id: 'tpl_townhouse_5x13',
    name: 'Nhà phố 1 trệt 5×13m',
    areaLabel: '65 m²',
    description: 'Nhà ống Việt Nam với cầu thang giữa & WC sau.',
    create: createVietnameseTownhouse,
  },
  {
    id: 'tpl_open_studio',
    name: 'Studio mở tối giản',
    areaLabel: '38 m²',
    description: 'Không gian mở kết hợp ngủ, bếp đảo & bàn làm việc.',
    create: createOpenStudio,
  },
  {
    id: 'tpl_blank',
    name: 'Mặt bằng trống',
    areaLabel: 'Tự do',
    description: 'Bắt đầu vẽ tường, vách và đo đạc từ đầu.',
    create: createBlankPlan,
  },
];

export function clonePlan(plan: FloorPlan): FloorPlan {
  return JSON.parse(JSON.stringify(plan)) as FloorPlan;
}
