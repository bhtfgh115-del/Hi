import {
  CatalogItemDef,
  ConstructionPhase,
  FloorMaterialId,
  FurnitureCategory,
  FurnitureKind,
  MaterialDef,
  OpeningGroup,
  OpeningKind,
  WallMaterialId,
} from '../types/plan';

export const PHASE_LABELS: Array<{ id: ConstructionPhase; label: string; desc: string }> = [
  { id: 'all', label: 'Tổng thể', desc: 'Hiển thị toàn bộ công trình và cảnh quan.' },
  { id: 'foundation', label: 'Đào móng', desc: 'Hố đào đất, bê tông lót, móng đơn/băng/bè, đà kiềng, cọc.' },
  { id: 'structure', label: 'Kết cấu', desc: 'Tường xây, cột dầm, lỗ trống sàn, cầu thang, tường rào.' },
  { id: 'finishing', label: 'Hoàn thiện', desc: 'Sơn bả, ốp lát sàn, cửa gỗ/thép/nhôm kính, lam gỗ, kính.' },
  { id: 'roof', label: 'Mái', desc: 'Mái sàn bê tông (mái bằng), mái ngói 2/4 dốc, mái tôn.' },
  { id: 'mep', label: 'Điện nước (MEP)', desc: 'Mạng lưới dây dẫn, ống cấp thoát nước, điều hòa, đèn, WC.' },
  { id: 'furnishing', label: 'Nội thất', desc: 'Đồ gia dụng, sofa, giường, sân vườn, hồ bơi, xe.' },
];

export const LAYER_GROUPS: Array<{
  id: CatalogItemDef['layerGroup'];
  label: string;
  desc: string;
}> = [
  { id: 'Kết cấu & Thang', label: 'Kết cấu & Thang', desc: 'Cột, dầm, lỗ trống, mái, 6 kiểu cầu thang, cổng rào' },
  { id: 'Hoàn thiện', label: 'Hoàn thiện', desc: 'Vách lam, vách kính, bông gió, rèm, tranh gương' },
  { id: 'Thiết bị MEP', label: 'Thiết bị MEP', desc: 'Điều hòa, đèn, quạt, tủ điện, NLMT, camera, WC' },
  { id: 'Nội thất', label: 'Nội thất', desc: 'Phòng khách, ngủ, bếp, ăn, làm việc' },
  { id: 'Cảnh quan & Xe', label: 'Cảnh quan & Xe', desc: 'Cây cối, hồ bơi, chòi nghỉ, ô tô, xe máy' },
];

export const CATEGORY_LABELS: Array<{
  id: FurnitureCategory;
  label: string;
  layerGroup: CatalogItemDef['layerGroup'];
  phase: ConstructionPhase;
}> = [
  { id: 'structure', label: 'Kết cấu & Rào', layerGroup: 'Kết cấu & Thang', phase: 'structure' },
  { id: 'stairs', label: 'Cầu thang (6 kiểu)', layerGroup: 'Kết cấu & Thang', phase: 'structure' },
  { id: 'finishing', label: 'Ốp lát & Vách', layerGroup: 'Hoàn thiện', phase: 'finishing' },
  { id: 'mep', label: 'Điện nước & Đèn', layerGroup: 'Thiết bị MEP', phase: 'mep' },
  { id: 'bathroom', label: 'Phòng tắm', layerGroup: 'Thiết bị MEP', phase: 'mep' },
  { id: 'living', label: 'Phòng khách', layerGroup: 'Nội thất', phase: 'furnishing' },
  { id: 'bedroom', label: 'Phòng ngủ', layerGroup: 'Nội thất', phase: 'furnishing' },
  { id: 'kitchen', label: 'Bếp & Ăn', layerGroup: 'Nội thất', phase: 'furnishing' },
  { id: 'office', label: 'Làm việc', layerGroup: 'Nội thất', phase: 'furnishing' },
  { id: 'landscape', label: 'Cảnh quan & Xe', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing' },
];

export const WALL_MATERIALS: MaterialDef<WallMaterialId>[] = [
  // Sơn & hoàn thiện trong nhà
  { id: 'plaster_white', name: 'Sơn trắng mịn', group: 'Sơn nước', description: 'Sơn nội thất mờ, giúp phòng sáng rộng và dễ phối đồ.', color: '#F3F2EE', accent: '#E2E0D9', roughness: 0.92, metalness: 0 },
  { id: 'plaster_cream', name: 'Sơn kem ấm', group: 'Sơn nước', description: 'Tông be sáng ấm áp hợp phong cách hiện đại/Japandi.', color: '#ECE5D6', accent: '#D9CEB8', roughness: 0.92, metalness: 0 },
  { id: 'plaster_sage', name: 'Xanh xám sage', group: 'Sơn nước', description: 'Tông xanh dịu mát cho phòng ngủ hoặc mảng nhấn.', color: '#D3DDD6', accent: '#B8C7BD', roughness: 0.9, metalness: 0 },
  { id: 'plaster_slate', name: 'Xám ghi hiện đại', group: 'Sơn nước', description: 'Sơn ngoại thất/mặt tiền ít bám bụi, sang trọng.', color: '#8A949E', accent: '#717B85', roughness: 0.88, metalness: 0 },
  // Vật liệu thô & xây dựng
  { id: 'concrete', name: 'Bê tông hiệu ứng', group: 'Xây dựng', description: 'Tường bê tông trần chống thấm, phong cách tối giản.', color: '#B4B7BA', accent: '#979B9F', roughness: 0.84, metalness: 0.04 },
  { id: 'brick_red', name: 'Gạch nung thô', group: 'Xây dựng', description: 'Gạch xây không trát chịu lực hoặc trang trí Industrial.', color: '#A9614B', accent: '#C8B9AA', roughness: 0.95, metalness: 0 },
  { id: 'brick_tile', name: 'Gạch thẻ mặt tiền', group: 'Hoàn thiện', description: 'Gạch ốp ngoại thất bền màu, chống rêu mốc.', color: '#B87A5C', accent: '#E0D6CB', roughness: 0.82, metalness: 0 },
  { id: 'breeze_block', name: 'Gạch bông gió', group: 'Hoàn thiện', description: 'Lấy sáng và thông gió tự nhiên cho mặt tiền, tường rào.', color: '#E4E0D8', accent: '#A8A298', roughness: 0.9, metalness: 0 },
  // Ốp trang trí & đá
  { id: 'wood_panel', name: 'Lam gỗ sồi', group: 'Ốp trang trí', description: 'Lam sóng gỗ nội thất cách âm nhẹ và tăng độ ấm.', color: '#B98C5E', accent: '#8E6742', roughness: 0.72, metalness: 0 },
  { id: 'wood_teak', name: 'Gỗ nhựa ngoài trời', group: 'Ốp trang trí', description: 'Thanh gỗ composite chịu mưa nắng cho ban công, hiên.', color: '#8A5D3B', accent: '#5E3D24', roughness: 0.68, metalness: 0 },
  { id: 'marble_light', name: 'Đá marble sáng', group: 'Đá ốp', description: 'Vân mây sang trọng cho vách TV, sảnh và phòng tắm.', color: '#E8E6E1', accent: '#BFB8AC', roughness: 0.28, metalness: 0.05 },
  { id: 'granite_dark', name: 'Đá granite đen', group: 'Đá ốp', description: 'Đá tự nhiên siêu cứng, chống thấm tốt cho chân tường, cổng.', color: '#3E434A', accent: '#626870', roughness: 0.3, metalness: 0.1 },
  { id: 'stone_split', name: 'Đá chẻ tường rào', group: 'Đá ốp', description: 'Đá bóc lồi tự nhiên ốp trụ cổng, hàng rào và bồn cây.', color: '#8F8A82', accent: '#615D56', roughness: 0.94, metalness: 0 },
  { id: 'laterite_gray', name: 'Đá ong xám', group: 'Đá ốp', description: 'Đá lỗ ong xám mát mắt rất được ưa chuộng ở nhà phố Việt Nam.', color: '#6E7275', accent: '#4C5054', roughness: 0.95, metalness: 0 },
  // Kính & kim loại
  { id: 'glass_wall', name: 'Vách kính cường lực', group: 'Kính & Kim loại', description: 'Kính an toàn 10–12mm lấy sáng tối đa cho văn phòng, ban công.', color: '#BFE0F0', accent: '#2E3540', roughness: 0.1, metalness: 0.18 },
  { id: 'corrugated', name: 'Tôn sóng lợp/vách', group: 'Kính & Kim loại', description: 'Tôn lạnh mạ màu che chắn nhà xe, kho hoặc mái phụ.', color: '#7D8A96', accent: '#53606C', roughness: 0.42, metalness: 0.65 },
];

export const FLOOR_MATERIALS: MaterialDef<FloorMaterialId>[] = [
  { id: 'oak_wood', name: 'Sàn gỗ sồi', group: 'Gỗ', description: 'Gỗ công nghiệp/tự nhiên sáng ấm, hợp phòng ngủ & khách.', color: '#C89F6F', accent: '#9E774D', roughness: 0.56, metalness: 0 },
  { id: 'walnut_wood', name: 'Sàn gỗ óc chó', group: 'Gỗ', description: 'Gỗ nâu trầm sang trọng, vân đẹp và ít lộ vết bẩn.', color: '#6E4F3A', accent: '#4C3526', roughness: 0.5, metalness: 0 },
  { id: 'tile_cream', name: 'Gạch men kem 60', group: 'Gạch & Đá', description: 'Gạch bóng kính khổ lớn dễ lau chùi cho phòng khách, bếp.', color: '#E6DFD3', accent: '#CBC2B3', roughness: 0.34, metalness: 0.02 },
  { id: 'tile_gray', name: 'Gạch nhám xám', group: 'Gạch & Đá', description: 'Chống trơn trượt R11 an toàn cho phòng tắm và WC.', color: '#B8BCC0', accent: '#989DA2', roughness: 0.66, metalness: 0.02 },
  { id: 'marble_white', name: 'Đá marble trắng', group: 'Gạch & Đá', description: 'Mặt đá tự nhiên bóng gương cao cấp cho sảnh chính.', color: '#EFECE7', accent: '#BDB8B0', roughness: 0.18, metalness: 0.05 },
  { id: 'concrete_polish', name: 'Xi măng mài', group: 'Hiện đại', description: 'Sàn bê tông mài bóng liền mạch, bền chắc cho studio, gara.', color: '#A8ACB0', accent: '#8E9296', roughness: 0.42, metalness: 0.05 },
  { id: 'terrazzo', name: 'Đá mài Terrazzo', group: 'Hiện đại', description: 'Họa tiết hạt đá đa sắc sinh động cho bếp và quán cà phê.', color: '#DDD8D0', accent: '#A89F92', roughness: 0.38, metalness: 0.04 },
  { id: 'carpet_beige', name: 'Thảm dệt nỉ', group: 'Vải', description: 'Êm chân, tiêu âm hiệu quả cho phòng làm việc, ngủ.', color: '#D4CCC0', accent: '#B8B0A4', roughness: 0.96, metalness: 0 },
  { id: 'balcony_deck', name: 'Gỗ vỉ ban công', group: 'Ngoài trời', description: 'Vỉ gỗ thoát nước nhanh cho logia, sân thượng.', color: '#8F6A4A', accent: '#624730', roughness: 0.78, metalness: 0 },
  { id: 'cobble_stone', name: 'Đá cubic lát sân', group: 'Ngoài trời', description: 'Đá chẻ tự nhiên chịu tải xe hơi đậu sân trước.', color: '#8F9396', accent: '#65696D', roughness: 0.88, metalness: 0 },
  { id: 'paver_brick', name: 'Gạch con sâu vỉa hè', group: 'Ngoài trời', description: 'Gạch bê tông tự chèn thoát nước sân trước/lối đi.', color: '#B48874', accent: '#856254', roughness: 0.9, metalness: 0 },
  { id: 'garden_gravel', name: 'Sỏi cuội sân vườn', group: 'Ngoài trời', description: 'Rải sỏi trắng xám quanh bồn cây, lối dạo vườn.', color: '#CBC7BF', accent: '#9B968C', roughness: 0.92, metalness: 0 },
  { id: 'garden_turf', name: 'Cỏ Nhật sân vườn', group: 'Ngoài trời', description: 'Thảm cỏ xanh mượt tạo mảng mát cho sân vườn biệt thự.', color: '#6E9A5E', accent: '#4C7340', roughness: 0.95, metalness: 0 },
  { id: 'pool_tile', name: 'Gạch mosaic hồ bơi', group: 'Ngoài trời', description: 'Gạch xanh ngọc chống thấm cho đáy hồ bơi và tiểu cảnh.', color: '#45A7C4', accent: '#257B96', roughness: 0.2, metalness: 0.08 },
];

export const OPENING_GROUPS: OpeningGroup[] = [
  'Cửa gỗ',
  'Cửa thép',
  'Nhôm kính',
  'Vách kính',
  'Cửa sổ',
  'Thông phòng',
];

export const OPENING_DEFS: Record<
  OpeningKind,
  {
    name: string;
    group: OpeningGroup;
    materialTag: string;
    description: string;
    width: number;
    height: number;
    sillHeight: number;
    isWindow: boolean;
    frameColor: string;
    leafColor: string;
  }
> = {
  // Cửa gỗ
  door_single: { name: 'Cửa gỗ 1 cánh', group: 'Cửa gỗ', materialTag: 'Gỗ tự nhiên / MDF', description: 'Cửa phòng ngủ thông dụng bản lề thép.', width: 0.9, height: 2.15, sillHeight: 0, isWindow: false, frameColor: '#4A3B2F', leafColor: '#B88D63' },
  door_double: { name: 'Cửa gỗ chính 2 cánh', group: 'Cửa gỗ', materialTag: 'Gỗ Lim / Gõ đỏ', description: 'Cửa sảnh mặt tiền rộng 1.6m sang trọng.', width: 1.6, height: 2.28, sillHeight: 0, isWindow: false, frameColor: '#3D2E23', leafColor: '#8B6240' },
  // Cửa thép
  door_steel_single: { name: 'Cửa thép chống cháy 1 cánh', group: 'Cửa thép', materialTag: 'Thép sơn tĩnh điện', description: 'Cửa thoát hiểm / cửa phụ an toàn cách nhiệt.', width: 0.95, height: 2.15, sillHeight: 0, isWindow: false, frameColor: '#252B33', leafColor: '#4B5563' },
  door_steel_double: { name: 'Cửa thép vân gỗ 2 cánh', group: 'Cửa thép', materialTag: 'Thép mạ điện vân gỗ', description: 'Cửa mặt tiền bền bỉ chống cong vênh, khóa đa điểm.', width: 1.7, height: 2.3, sillHeight: 0, isWindow: false, frameColor: '#262C36', leafColor: '#7A4C32' },
  // Nhôm kính
  door_alu_glass: { name: 'Cửa nhôm kính Xingfa mở quay', group: 'Nhôm kính', materialTag: 'Nhôm Xingfa + Kính', description: 'Cửa ban công/hông nhà kín khít, cách âm tốt.', width: 0.92, height: 2.2, sillHeight: 0, isWindow: false, frameColor: '#262C35', leafColor: '#9CCCE3' },
  door_sliding: { name: 'Cửa lùa nhôm kính 2 cánh', group: 'Nhôm kính', materialTag: 'Nhôm trượt + Kính', description: 'Cửa trượt ra sân sau/logia tiết kiệm diện tích.', width: 1.8, height: 2.25, sillHeight: 0, isWindow: false, frameColor: '#2B313A', leafColor: '#A8D0E6' },
  door_sliding_4: { name: 'Cửa lùa nhôm kính 4 cánh', group: 'Nhôm kính', materialTag: 'Nhôm hệ 93 + Kính', description: 'Khẩu độ lớn mở rộng tầm nhìn sân vườn/hồ bơi.', width: 3.0, height: 2.35, sillHeight: 0, isWindow: false, frameColor: '#232830', leafColor: '#A4CEE6' },
  door_wc_alu: { name: 'Cửa WC nhôm kính mờ', group: 'Nhôm kính', materialTag: 'Nhôm chống nước', description: 'Kính mờ riêng tư, bền ẩm tuyệt đối cho phòng tắm.', width: 0.78, height: 2.1, sillHeight: 0, isWindow: false, frameColor: '#374151', leafColor: '#D6E4EC' },
  // Vách kính
  door_glass_pivot: { name: 'Cửa kính cường lực bản lề sàn', group: 'Vách kính', materialTag: 'Kính 12mm không khung', description: 'Cửa văn phòng/showroom hiện đại tay nắm inox dài.', width: 1.6, height: 2.35, sillHeight: 0, isWindow: false, frameColor: '#1F242B', leafColor: '#C5E4F5' },
  window_floor: { name: 'Vách kính kịch sàn Panorama', group: 'Vách kính', materialTag: 'Kính hộp Low-E', description: 'Vách kính cố định full chiều cao tường cực thoáng.', width: 2.4, height: 2.4, sillHeight: 0.05, isWindow: true, frameColor: '#252B33', leafColor: '#A8D0E6' },
  window_fixed: { name: 'Vách kính cố định chia ô', group: 'Vách kính', materialTag: 'Khung nhôm mảnh', description: 'Ô kính lấy sáng cầu thang, giếng trời hoặc phòng làm việc.', width: 1.5, height: 1.8, sillHeight: 0.4, isWindow: true, frameColor: '#2B313A', leafColor: '#B8DCF0' },
  // Cửa sổ
  window_std: { name: 'Cửa sổ nhôm kính 2 cánh', group: 'Cửa sổ', materialTag: 'Nhôm kính mở quay', description: 'Cửa sổ phòng ngủ tiêu chuẩn lấy gió tự nhiên.', width: 1.4, height: 1.3, sillHeight: 0.9, isWindow: true, frameColor: '#2E3540', leafColor: '#B7DCF0' },
  window_wide: { name: 'Cửa sổ rộng 3–4 cánh', group: 'Cửa sổ', materialTag: 'Nhôm kính hệ lớn', description: 'Đón sáng tối đa cho phòng khách hoặc phòng ăn.', width: 2.2, height: 1.4, sillHeight: 0.85, isWindow: true, frameColor: '#2E3540', leafColor: '#B7DCF0' },
  window_louver: { name: 'Cửa sổ chớp / lam thông gió', group: 'Cửa sổ', materialTag: 'Lam nhôm/gỗ thoáng', description: 'Cửa thông gió WC, kho hoặc khu vực phơi đồ kín mưa.', width: 1.0, height: 0.85, sillHeight: 1.35, isWindow: true, frameColor: '#374151', leafColor: '#6B7280' },
  // Thông phòng
  archway: { name: 'Ô thông phòng / Cổng vòm', group: 'Thông phòng', materialTag: 'Tường mở rỗng', description: 'Lối đi không cánh nối phòng khách - bếp.', width: 1.3, height: 2.25, sillHeight: 0, isWindow: false, frameColor: '#E8E6E0', leafColor: '#E8E6E0' },
};

export const FURNITURE_CATALOG: CatalogItemDef[] = [
  // ================= KẾT CẤU & LỖ TRỐNG =================
  {
    kind: 'column', name: 'Cột vuông BTCT', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 0.3, depth: 0.3, height: 3.0, elevation: 0,
    primaryColor: '#E4E2DC', secondaryColor: '#A6A29A', summary: '30×30×300',
    description: 'Cột trụ bê tông cốt thép chịu lực hoặc cột hiên nhà.',
  },
  {
    kind: 'column_round', name: 'Cột tròn sảnh', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 0.35, depth: 0.35, height: 3.0, elevation: 0,
    primaryColor: '#EAE8E2', secondaryColor: '#BFB9AE', summary: 'Ø35×300 cm',
    description: 'Cột tròn trang trí sảnh chính, ban công.',
  },
  {
    kind: 'beam', name: 'Dầm bê tông / đà', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 3.6, depth: 0.25, height: 0.35, elevation: 2.65,
    primaryColor: '#BFC2C6', secondaryColor: '#8E9296', summary: '360×25×35',
    description: 'Dầm ngang chịu lực (hiện nét đứt ở chế độ Nét ẩn 2D).',
  },
  {
    kind: 'floor_void', name: 'Lỗ trống sàn / Thông tầng', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 2.2, depth: 2.8, height: 0.24, elevation: 0,
    primaryColor: '#E2E8F0', secondaryColor: '#1E293B', summary: 'Lỗ kỹ thuật / thang',
    description: 'Tạo ô thông tầng, giếng trời hoặc lỗ chờ cầu thang trên sàn.',
  },
  {
    kind: 'roof_slab', name: 'Mái bằng / sê nô', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 4.5, depth: 2.2, height: 0.16, elevation: 2.95,
    primaryColor: '#DEDCD6', secondaryColor: '#4B525C', summary: '450×220 cm',
    description: 'Tấm mái bê tông che mưa nắng hiên nhà hoặc ban công.',
  },
  {
    kind: 'entry_steps', name: 'Bậc tam cấp sảnh', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 2.2, depth: 1.0, height: 0.45, elevation: 0,
    primaryColor: '#C8C5BE', secondaryColor: '#4E535A', summary: '220×100 cm',
    description: 'Bậc thềm đá granite 3 bậc tôn cao nền nhà so với sân.',
  },
  {
    kind: 'fence_concrete', name: 'Tường rào bê tông', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 3.0, depth: 0.22, height: 1.9, elevation: 0,
    primaryColor: '#DCD9D2', secondaryColor: '#6E7278', summary: '300×22×190',
    description: 'Đoạn tường rào xây đặc kèm trụ và mũ bê tông chống thấm.',
  },
  {
    kind: 'fence_iron', name: 'Hàng rào sắt hộp', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 3.0, depth: 0.16, height: 1.9, elevation: 0,
    primaryColor: '#2B313A', secondaryColor: '#D8D4CC', summary: '300×16×190',
    description: 'Chân tường xây thấp kết hợp song sắt sơn tĩnh điện thoáng.',
  },
  {
    kind: 'gate_double', name: 'Cổng chính 2 cánh', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 3.2, depth: 0.26, height: 2.1, elevation: 0,
    primaryColor: '#2E343D', secondaryColor: '#9C734B', summary: '320×210 cm',
    description: 'Cổng nhà khung thép ốp nan gỗ, có 2 trụ cổng lớn.',
  },
  {
    kind: 'water_tank', name: 'Bồn nước inox 1500L', category: 'structure', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 1.15, depth: 1.15, height: 1.7, elevation: 0,
    primaryColor: '#D5DBE0', secondaryColor: '#4A525C', summary: 'Ø115×170',
    description: 'Bồn chứa nước sinh hoạt đứng kèm chân đế thép không gỉ.',
  },

  // ================= CẦU THANG (6 KIỂU) =================
  {
    kind: 'stairs', name: 'Thang thẳng gỗ bậc hở', category: 'stairs', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 1.0, depth: 3.2, height: 3.0, elevation: 0,
    primaryColor: '#9E744B', secondaryColor: '#292F38', summary: '100×320 cm',
    description: 'Khung thép hộp mặt bậc gỗ sồi thoáng sáng cho nhà phố.',
  },
  {
    kind: 'stairs_l', name: 'Thang chữ L chiếu nghỉ', category: 'stairs', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 2.1, depth: 2.5, height: 3.1, elevation: 0,
    primaryColor: '#A98057', secondaryColor: '#363C44', summary: '210×250 cm',
    description: 'Cầu thang có chiếu nghỉ góc 90°, tiết kiệm chiều sâu.',
  },
  {
    kind: 'stairs_u', name: 'Thang chữ U 2 vế', category: 'stairs', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 2.2, depth: 2.8, height: 3.2, elevation: 0,
    primaryColor: '#9C734B', secondaryColor: '#272E38', summary: '220×280 cm',
    description: 'Cầu thang 2 vế song song có chiếu nghỉ giữa chuẩn biệt thự/nhà ống.',
  },
  {
    kind: 'stairs_spiral', name: 'Thang xoắn ốc thép gỗ', category: 'stairs', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 1.6, depth: 1.6, height: 3.2, elevation: 0,
    primaryColor: '#B5895A', secondaryColor: '#232830', summary: 'Ø160 cm',
    description: 'Thang trục thép trung tâm xoay 360° siêu gọn cho gác lửng/tầng tum.',
  },
  {
    kind: 'stairs_concrete', name: 'Thang bê tông ốp đá', category: 'stairs', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 1.1, depth: 3.5, height: 3.2, elevation: 0,
    primaryColor: '#3F444C', secondaryColor: '#E5E2DC', summary: '110×350 cm',
    description: 'Bản thang bê tông đúc đặc cổ bậc trắng ốp mặt đá đen kim sa.',
  },
  {
    kind: 'stairs_cantilever', name: 'Thang bay xương cá', category: 'stairs', layerGroup: 'Kết cấu & Thang', phase: 'structure',
    width: 1.05, depth: 3.3, height: 3.1, elevation: 0,
    primaryColor: '#C49A6C', secondaryColor: '#93C5FD', summary: 'Lan can kính',
    description: 'Bậc gỗ gắn tường console kèm lan can kính cường lực hiện đại.',
  },

  // ================= HOÀN THIỆN =================
  {
    kind: 'slat_panel', name: 'Vách lam gỗ trang trí', category: 'finishing', layerGroup: 'Hoàn thiện', phase: 'finishing',
    width: 1.6, depth: 0.12, height: 2.8, elevation: 0,
    primaryColor: '#B5895A', secondaryColor: '#2D323A', summary: '160×12×280',
    description: 'Vách nan dọc che cầu thang hoặc phân khu khách - bếp.',
  },
  {
    kind: 'glass_partition', name: 'Vách kính khung nhôm', category: 'finishing', layerGroup: 'Hoàn thiện', phase: 'finishing',
    width: 2.0, depth: 0.08, height: 2.6, elevation: 0,
    primaryColor: '#A8D0E6', secondaryColor: '#252B33', summary: '200×8×260',
    description: 'Vách kính cường lực chia ô nhôm mảnh lấy sáng xuyên phòng.',
  },
  {
    kind: 'breeze_screen', name: 'Vách gạch bông gió', category: 'finishing', layerGroup: 'Hoàn thiện', phase: 'finishing',
    width: 1.8, depth: 0.15, height: 2.4, elevation: 0,
    primaryColor: '#E5E1D8', secondaryColor: '#A6A096', summary: '180×15×240',
    description: 'Mảng chắn nắng gió nghệ thuật cho mặt tiền và sân sau.',
  },
  {
    kind: 'pergola', name: 'Giàn mái Pergola', category: 'finishing', layerGroup: 'Hoàn thiện', phase: 'finishing',
    width: 3.6, depth: 2.8, height: 2.8, elevation: 0,
    primaryColor: '#8B6544', secondaryColor: '#363C44', summary: '360×280 cm',
    description: 'Giàn lam gỗ thép che nắng sân vườn, góc café ngoài trời.',
  },
  {
    kind: 'curtain', name: 'Bộ rèm cửa 2 lớp', category: 'finishing', layerGroup: 'Hoàn thiện', phase: 'finishing',
    width: 2.2, depth: 0.18, height: 2.65, elevation: 0.05,
    primaryColor: '#DED9CE', secondaryColor: '#F7F5F0', summary: '220×265 cm',
    description: 'Rèm vải cản sáng kèm lớp voan trắng trang trí cửa kính.',
  },
  {
    kind: 'wall_mirror', name: 'Gương soi toàn thân', category: 'finishing', layerGroup: 'Hoàn thiện', phase: 'finishing',
    width: 0.72, depth: 0.05, height: 1.75, elevation: 0.15,
    primaryColor: '#DCE8F0', secondaryColor: '#3A3F47', summary: '72×175 cm',
    description: 'Gương viền mảnh mở rộng thị giác cho sảnh/phòng ngủ.',
  },
  {
    kind: 'wall_art', name: 'Tranh treo tường', category: 'finishing', layerGroup: 'Hoàn thiện', phase: 'finishing',
    width: 1.2, depth: 0.05, height: 0.8, elevation: 1.25,
    primaryColor: '#D9CBB8', secondaryColor: '#3B424C', summary: '120×80 cm',
    description: 'Tranh canvas khung mảnh điểm nhấn mảng tường sofa.',
  },

  // ================= THIẾT BỊ MEP =================
  { kind: 'air_conditioner', name: 'Điều hòa treo tường', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.92, depth: 0.24, height: 0.3, elevation: 2.35, primaryColor: '#F2F4F6', secondaryColor: '#C5CBD3', summary: '92×24 cm', description: 'Dàn lạnh Inverter gắn tường tiết kiệm điện.' },
  { kind: 'ceiling_fan', name: 'Quạt trần 5 cánh', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 1.32, depth: 1.32, height: 0.42, elevation: 2.52, primaryColor: '#8B6849', secondaryColor: '#2B313A', summary: 'Ø132 cm', description: 'Quạt trần cánh gỗ kết hợp đèn LED trung tâm.' },
  { kind: 'pendant_light', name: 'Đèn thả trần', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.52, depth: 0.52, height: 0.78, elevation: 2.1, primaryColor: '#F6DFB0', secondaryColor: '#2D3138', summary: 'Ø52 cm', description: 'Đèn trang trí bàn ăn hoặc quầy đảo bếp ấm cúng.' },
  { kind: 'track_light', name: 'Đèn rọi ray LED', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 1.5, depth: 0.16, height: 0.22, elevation: 2.75, primaryColor: '#252B33', secondaryColor: '#F7E2B8', summary: 'Dài 150 cm', description: 'Thanh ray 4 bóng rọi tranh tường hoặc không gian trưng bày.' },
  { kind: 'electrical_panel', name: 'Tủ điện tổng âm tường', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.52, depth: 0.12, height: 0.68, elevation: 1.35, primaryColor: '#E5E8EC', secondaryColor: '#4A5563', summary: '52×68 cm', description: 'Hộp chứa CB tổng và các nhánh điện chiếu sáng/ổ cắm.' },
  { kind: 'mep_outlet', name: 'Ổ cắm điện đôi', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.16, depth: 0.06, height: 0.12, elevation: 0.35, primaryColor: '#F8FAFC', secondaryColor: '#F59E0B', summary: 'Gắn tường', description: 'Đầu cuối ổ cắm nguồn âm tường 3 chấu an toàn.' },
  { kind: 'mep_switch', name: 'Công tắc đèn', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.14, depth: 0.06, height: 0.14, elevation: 1.25, primaryColor: '#F8FAFC', secondaryColor: '#F97316', summary: 'Gắn tường', description: 'Mặt hạt công tắc đôi điều khiển chiếu sáng trần.' },
  { kind: 'mep_water_pump', name: 'Bơm / Đồng hồ nước', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.42, depth: 0.28, height: 0.32, elevation: 0, primaryColor: '#0284C7', secondaryColor: '#334155', summary: 'Đầu nguồn nước', description: 'Cụm máy bơm tăng áp & đồng hồ tổng cấp nước lạnh.' },
  { kind: 'mep_drain_pit', name: 'Hố ga thoát nước', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.55, depth: 0.55, height: 0.16, elevation: 0, primaryColor: '#64748B', secondaryColor: '#334155', summary: 'Đầu thu thoát', description: 'Hố ga thu gom ống thoát thải và nước mưa ra ngoài.' },
  { kind: 'septic_tank', name: 'Bể phốt 3 ngăn', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'foundation', width: 2.2, depth: 1.4, height: 1.35, elevation: -1.35, primaryColor: '#94A3B8', secondaryColor: '#334155', summary: '220×140×135 cm', description: 'Bể tự hoại 3 ngăn bê tông cốt thép âm đất kèm nắp thăm và ống chờ PVC.' },
  { kind: 'mep_faucet', name: 'Vòi nước / Đầu chờ', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.16, depth: 0.18, height: 0.18, elevation: 0.6, primaryColor: '#CBD5E1', secondaryColor: '#0284C7', summary: 'Gắn tường', description: 'Đầu chờ cấp nước lạnh/nóng cho máy giặt hoặc bồn rửa.' },
  { kind: 'mep_floor_drain', name: 'Phễu thu sàn', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.16, depth: 0.16, height: 0.03, elevation: 0, primaryColor: '#94A3B8', secondaryColor: '#334155', summary: 'Âm sàn', description: 'Ga thoát sàn inox chống mùi cho khu WC và ban công.' },
  { kind: 'solar_heater', name: 'Máy nước nóng NLMT', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 1.85, depth: 1.55, height: 1.25, elevation: 0, primaryColor: '#CBD2DA', secondaryColor: '#1E3A5F', summary: '185×155 cm', description: 'Bình bảo ôn kèm giàn ống thủy tinh chân không đặt sân thượng.' },
  { kind: 'solar_panel', name: 'Pin năng lượng mặt trời', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 1.75, depth: 1.1, height: 0.35, elevation: 0, primaryColor: '#1F3A5E', secondaryColor: '#C5CBD3', summary: '175×110 cm', description: 'Tấm pin áp mái nghiêng khung nhôm anod hóa.' },
  { kind: 'cctv_cam', name: 'Camera an ninh ngoài', category: 'mep', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.16, depth: 0.26, height: 0.16, elevation: 2.55, primaryColor: '#F2F4F6', secondaryColor: '#1E242B', summary: 'Gắn tường', description: 'Camera quan sát cổng và sân trước ban ngày/ban đêm.' },
  // Phòng tắm (MEP)
  { kind: 'toilet', name: 'Bồn cầu sứ', category: 'bathroom', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.44, depth: 0.68, height: 0.78, elevation: 0, primaryColor: '#F5F6F7', secondaryColor: '#CBD2DA', summary: '44×68 cm', description: 'Bàn cầu liền khối men sứ chống bám bẩn.' },
  { kind: 'sink_vanity', name: 'Lavabo tủ gương', category: 'bathroom', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 0.9, depth: 0.52, height: 1.85, elevation: 0, primaryColor: '#F2F3F4', secondaryColor: '#7C6248', summary: '90×52 cm', description: 'Tủ chậu rửa mặt kèm vòi nóng lạnh và gương soi.' },
  { kind: 'bathtub', name: 'Bồn tắm nằm', category: 'bathroom', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 1.7, depth: 0.78, height: 0.58, elevation: 0, primaryColor: '#F4F5F6', secondaryColor: '#9EA6B0', summary: '170×78 cm', description: 'Bồn tắm độc lập thư giãn kèm sen vòi đứng.' },
  { kind: 'shower_box', name: 'Buồng tắm kính', category: 'bathroom', layerGroup: 'Thiết bị MEP', phase: 'mep', width: 1.0, depth: 1.0, height: 2.1, elevation: 0, primaryColor: '#B8D9EC', secondaryColor: '#2B313A', summary: '100×100 cm', description: 'Vách tắm kính đứng ngăn nước khu ướt/khô.' },

  // ================= NỘI THẤT =================
  {
    kind: 'sofa_l', name: 'Sofa góc chữ L', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing',
    width: 2.6, depth: 1.7, height: 0.82, elevation: 0,
    primaryColor: '#5B6770', secondaryColor: '#C8A986', summary: '260×170 cm',
    description: 'Sofa phòng khách cỡ lớn bọc vải nỉ kèm gối tựa.',
    colorPresets: [
      { label: 'Xám khói', primary: '#5B6770', secondary: '#C8A986' },
      { label: 'Kem bouclé', primary: '#DDD6C9', secondary: '#7D6A58' },
      { label: 'Xanh rêu', primary: '#496356', secondary: '#D9C8B2' },
    ],
  },
  { kind: 'sofa_3', name: 'Sofa băng 3 chỗ', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 2.2, depth: 0.92, height: 0.84, elevation: 0, primaryColor: '#6D7A84', secondaryColor: '#3C322A', summary: '220×92 cm', description: 'Sofa gọn gàng hợp nhà phố 4–5m ngang.' },
  { kind: 'armchair', name: 'Ghế bành đơn', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 0.84, depth: 0.82, height: 0.8, elevation: 0, primaryColor: '#A96E4B', secondaryColor: '#4B3A2E', summary: '84×82 cm', description: 'Ghế thư giãn đọc sách hoặc phối kèm bộ sofa.' },
  { kind: 'coffee_table', name: 'Bàn trà gỗ kính', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.2, depth: 0.65, height: 0.42, elevation: 0, primaryColor: '#9C734B', secondaryColor: '#2E343B', summary: '120×65 cm', description: 'Bàn trà 2 tầng mặt gỗ phối kệ kính hiện đại.' },
  { kind: 'tv_console', name: 'Kệ TV & Tivi 55"', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 2.0, depth: 0.42, height: 1.25, elevation: 0, primaryColor: '#8B6849', secondaryColor: '#1E232A', summary: '200×42 cm', description: 'Tủ TV ngăn kéo âm kèm TV màn hình phẳng.' },
  { kind: 'rug', name: 'Thảm trải sàn', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 2.4, depth: 1.7, height: 0.025, elevation: 0, primaryColor: '#CFC6B8', secondaryColor: '#9D9284', summary: '240×170 cm', description: 'Thảm dệt định vị khu vực ngồi phòng khách.' },
  { kind: 'bookshelf', name: 'Kệ sách đứng', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.0, depth: 0.36, height: 1.95, elevation: 0, primaryColor: '#A67E57', secondaryColor: '#2B3038', summary: '100×36 cm', description: 'Kệ gỗ 5 tầng trưng bày sách và đồ lưu niệm.' },
  { kind: 'shoe_cabinet', name: 'Tủ giày sảnh vào', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.1, depth: 0.35, height: 1.05, elevation: 0, primaryColor: '#EAE4DA', secondaryColor: '#8B6846', summary: '110×35 cm', description: 'Tủ để giày gọn gàng ngay cạnh cửa chính.' },
  { kind: 'floor_lamp', name: 'Đèn cây đứng', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 0.45, depth: 0.45, height: 1.65, elevation: 0, primaryColor: '#F3DFB8', secondaryColor: '#2D323A', summary: 'Cao 165 cm', description: 'Đèn góc sofa tạo ánh sáng ấm buổi tối.' },
  { kind: 'stand_fan', name: 'Quạt cây đứng', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 0.42, depth: 0.42, height: 1.25, elevation: 0, primaryColor: '#ECEFF2', secondaryColor: '#3A434E', summary: 'Cao 125 cm', description: 'Vật dụng làm mát quen thuộc trong sinh hoạt hàng ngày.' },
  { kind: 'vase_decor', name: 'Bình hoa gốm', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 0.3, depth: 0.3, height: 0.48, elevation: 0.42, primaryColor: '#D9CFC1', secondaryColor: '#5B7C5E', summary: 'Trang trí bàn', description: 'Lọ gốm mộc kèm cành lá decor đặt bàn trà/kệ.' },
  { kind: 'tea_set', name: 'Khay ấm chén trà', category: 'living', layerGroup: 'Nội thất', phase: 'furnishing', width: 0.42, depth: 0.28, height: 0.14, elevation: 0.42, primaryColor: '#E8E3DC', secondaryColor: '#6D5239', summary: 'Đặt bàn trà', description: 'Bộ ấm trà sứ tiếp khách đặt gọn trên mặt bàn.' },

  // Phòng ngủ
  {
    kind: 'bed_double', name: 'Giường đôi Queen', category: 'bedroom', layerGroup: 'Nội thất', phase: 'furnishing',
    width: 1.8, depth: 2.1, height: 1.05, elevation: 0,
    primaryColor: '#E8E3DC', secondaryColor: '#6C7D8C', summary: '180×210 cm',
    description: 'Giường 1m8 đầy đủ đầu giường bọc nệm, nệm, gối và chăn.',
    colorPresets: [
      { label: 'Xanh xám', primary: '#E8E3DC', secondary: '#6C7D8C' },
      { label: 'Trắng be', primary: '#F1EFEA', secondary: '#C4B39D' },
      { label: 'Rêu dịu', primary: '#EAE8E2', secondary: '#5F776B' },
    ],
  },
  { kind: 'bed_single', name: 'Giường đơn', category: 'bedroom', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.2, depth: 2.0, height: 0.95, elevation: 0, primaryColor: '#ECE9E2', secondaryColor: '#8B9AA6', summary: '120×200 cm', description: 'Giường cho phòng ngủ nhỏ hoặc phòng trẻ em.' },
  { kind: 'wardrobe', name: 'Tủ quần áo gỗ', category: 'bedroom', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.8, depth: 0.6, height: 2.2, elevation: 0, primaryColor: '#EAE4DA', secondaryColor: '#8B6846', summary: '180×60×220', description: 'Tủ áo 3 cánh gỗ công nghiệp chống ẩm.' },
  { kind: 'wardrobe_glass', name: 'Tủ áo cánh kính', category: 'bedroom', layerGroup: 'Nội thất', phase: 'furnishing', width: 2.0, depth: 0.6, height: 2.35, elevation: 0, primaryColor: '#3A3F47', secondaryColor: '#8C6E52', summary: '200×60×235', description: 'Tủ áo kính trà khung nhôm đen hiện đại.' },
  { kind: 'nightstand', name: 'Tab đầu giường', category: 'bedroom', layerGroup: 'Nội thất', phase: 'furnishing', width: 0.5, depth: 0.42, height: 0.55, elevation: 0, primaryColor: '#B3885E', secondaryColor: '#F3DFB8', summary: '50×42 cm', description: 'Kệ nhỏ cạnh giường kèm đèn ngủ ấm.' },
  { kind: 'vanity', name: 'Bàn trang điểm', category: 'bedroom', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.0, depth: 0.48, height: 1.38, elevation: 0, primaryColor: '#EDE7DE', secondaryColor: '#A9845B', summary: '100×48 cm', description: 'Bàn phấn có gương tròn và ngăn kéo đựng đồ.' },

  // Bếp & ăn
  { kind: 'kitchen_counter', name: 'Tủ bếp & chậu rửa', category: 'kitchen', layerGroup: 'Nội thất', phase: 'mep', width: 2.0, depth: 0.65, height: 0.88, elevation: 0, primaryColor: '#E5E2DC', secondaryColor: '#48505A', summary: '200×65 cm', description: 'Hệ tủ bếp dưới mặt đá kèm bồn rửa inox và vòi nước.' },
  { kind: 'kitchen_stove', name: 'Bếp từ & hút mùi', category: 'kitchen', layerGroup: 'Nội thất', phase: 'mep', width: 0.9, depth: 0.65, height: 2.1, elevation: 0, primaryColor: '#E5E2DC', secondaryColor: '#252B33', summary: '90×65 cm', description: 'Bếp từ đôi âm đá kèm máy hút mùi ống khói inox.' },
  { kind: 'kitchen_island', name: 'Đảo bếp đá', category: 'kitchen', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.8, depth: 0.85, height: 0.9, elevation: 0, primaryColor: '#4B5561', secondaryColor: '#ECE9E2', summary: '180×85 cm', description: 'Quầy đảo bếp soạn đồ kèm 2 ghế bar.' },
  { kind: 'kitchen_upper', name: 'Hệ tủ bếp treo', category: 'kitchen', layerGroup: 'Nội thất', phase: 'finishing', width: 1.8, depth: 0.36, height: 0.72, elevation: 1.5, primaryColor: '#F0EDE7', secondaryColor: '#9C734B', summary: 'Treo 150 cm', description: 'Tủ bếp trên sát tường tối ưu lưu trữ.' },
  { kind: 'fridge', name: 'Tủ lạnh Side-by-Side', category: 'kitchen', layerGroup: 'Nội thất', phase: 'mep', width: 0.92, depth: 0.72, height: 1.82, elevation: 0, primaryColor: '#8B949E', secondaryColor: '#2B313A', summary: '92×72×182', description: 'Tủ lạnh 2 cánh dung tích lớn mặt thép không gỉ.' },
  { kind: 'microwave', name: 'Lò vi sóng / nướng', category: 'kitchen', layerGroup: 'Nội thất', phase: 'mep', width: 0.56, depth: 0.42, height: 0.34, elevation: 0.88, primaryColor: '#2A3038', secondaryColor: '#D6DBE0', summary: 'Đặt mặt bếp', description: 'Thiết bị nấu nướng đặt trên mặt đá tủ bếp.' },
  { kind: 'washing_machine', name: 'Máy giặt cửa trước', category: 'kitchen', layerGroup: 'Nội thất', phase: 'mep', width: 0.62, depth: 0.62, height: 0.86, elevation: 0, primaryColor: '#F2F4F6', secondaryColor: '#2C3440', summary: '62×62×86', description: 'Máy giặt lồng ngang đặt logia, sân phơi hoặc WC.' },
  { kind: 'dining_table', name: 'Bộ bàn ăn 6 ghế', category: 'kitchen', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.8, depth: 1.35, height: 0.78, elevation: 0, primaryColor: '#9F754C', secondaryColor: '#49525C', summary: '180×135 cm', description: 'Bàn ăn gia đình gỗ tự nhiên kèm 6 ghế bọc nệm.' },
  { kind: 'dining_chair', name: 'Ghế ăn đơn', category: 'kitchen', layerGroup: 'Nội thất', phase: 'furnishing', width: 0.48, depth: 0.5, height: 0.84, elevation: 0, primaryColor: '#A98057', secondaryColor: '#5B656F', summary: '48×50 cm', description: 'Ghế ăn rời linh hoạt bổ sung chỗ ngồi.' },

  // Làm việc
  { kind: 'desk', name: 'Bàn làm việc & PC', category: 'office', layerGroup: 'Nội thất', phase: 'furnishing', width: 1.4, depth: 0.7, height: 1.25, elevation: 0, primaryColor: '#A98159', secondaryColor: '#282E36', summary: '140×70 cm', description: 'Bàn gỗ kèm màn hình máy tính và bàn phím.' },
  { kind: 'office_chair', name: 'Ghế xoay công thái học', category: 'office', layerGroup: 'Nội thất', phase: 'furnishing', width: 0.62, depth: 0.62, height: 1.12, elevation: 0, primaryColor: '#2C333D', secondaryColor: '#9AA3AE', summary: '62×62 cm', description: 'Ghế làm việc xoay 360° có tay vịn.' },

  // ================= CẢNH QUAN & XE =================
  { kind: 'plant_monstera', name: 'Chậu cây Monstera', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 0.55, depth: 0.55, height: 1.05, elevation: 0, primaryColor: '#48744A', secondaryColor: '#D6D0C4', summary: 'Cao 105 cm', description: 'Cây xanh lọc khí trong nhà hoặc ban công.' },
  { kind: 'plant_tree', name: 'Cây bàng Singapore', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 0.72, depth: 0.72, height: 1.75, elevation: 0, primaryColor: '#3E6B42', secondaryColor: '#B97852', summary: 'Cao 175 cm', description: 'Cây dáng cao tạo mảng xanh góc phòng khách/hiên.' },
  { kind: 'outdoor_tree', name: 'Cây cổ thụ sân vườn', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 2.6, depth: 2.6, height: 4.2, elevation: 0, primaryColor: '#4B7B47', secondaryColor: '#6B4F35', summary: 'Tán rộng 2.6m', description: 'Cây bóng mát trồng sân trước, sân sau hoặc ven rào.' },
  { kind: 'hedge_bush', name: 'Bồn hoa / hàng rào cây', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 2.0, depth: 0.55, height: 0.72, elevation: 0, primaryColor: '#4E8248', secondaryColor: '#8B8378', summary: '200×55 cm', description: 'Bồn xây trồng bụi cây xanh chạy dọc lối đi.' },
  { kind: 'garden_rock', name: 'Tiểu cảnh đá tảng', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 1.2, depth: 0.9, height: 0.65, elevation: 0, primaryColor: '#7C7F82', secondaryColor: '#5B804F', summary: '120×90 cm', description: 'Cụm đá tự nhiên điểm xuyết bụi cỏ cho vườn Nhật.' },
  { kind: 'garden_lamp', name: 'Đèn trụ sân vườn', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'mep', width: 0.24, depth: 0.24, height: 0.95, elevation: 0, primaryColor: '#F7DFB0', secondaryColor: '#252B33', summary: 'Cao 95 cm', description: 'Đèn cột chiếu lối đi sân vườn ban đêm.' },
  { kind: 'patio_set', name: 'Bàn ghế ngoài trời', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 1.9, depth: 1.9, height: 2.3, elevation: 0, primaryColor: '#9C734B', secondaryColor: '#E8E2D8', summary: 'Kèm dù che', description: 'Bộ bàn café sân vườn kèm 4 ghế và ô che nắng.' },
  { kind: 'swing_bench', name: 'Xích đu sân vườn', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 1.75, depth: 1.1, height: 1.85, elevation: 0, primaryColor: '#2F3640', secondaryColor: '#C8B9A6', summary: '175×110 cm', description: 'Ghế xích đu có mái che đặt ban công hoặc sân cỏ.' },
  { kind: 'bbq_grill', name: 'Bếp nướng BBQ', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 1.1, depth: 0.56, height: 1.15, elevation: 0, primaryColor: '#252B33', secondaryColor: '#B5BCC4', summary: '110×56 cm', description: 'Xe bếp nướng ngoài trời tổ chức tiệc sân vườn.' },
  { kind: 'gazebo', name: 'Chòi nghỉ gỗ sân vườn', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'structure', width: 3.0, depth: 3.0, height: 3.1, elevation: 0, primaryColor: '#8B6544', secondaryColor: '#4A525C', summary: '300×300 cm', description: 'Chòi mái dốc thư giãn uống trà giữa khu vườn.' },
  { kind: 'pool_rect', name: 'Hồ bơi gia đình', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'structure', width: 5.0, depth: 2.6, height: 0.35, elevation: 0, primaryColor: '#3BA3C7', secondaryColor: '#DCD8D0', summary: '500×260 cm', description: 'Bể bơi lát thành đá chống trượt kèm nước xanh mát.' },
  { kind: 'koi_pond', name: 'Hồ cá Koi tiểu cảnh', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 2.8, depth: 1.8, height: 0.35, elevation: 0, primaryColor: '#2E7D8C', secondaryColor: '#7C7A75', summary: '280×180 cm', description: 'Hồ cá viền đá cuội tạo sinh khí trước hiên nhà.' },
  {
    kind: 'car_sedan', name: 'Ô tô Sedan 4 chỗ', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing',
    width: 1.86, depth: 4.55, height: 1.46, elevation: 0,
    primaryColor: '#E5E8EC', secondaryColor: '#232830', summary: '186×455 cm',
    description: 'Xe hơi đỗ sân trước để canh chuẩn diện tích gara.',
    colorPresets: [
      { label: 'Trắng ngọc', primary: '#ECEFF2', secondary: '#232830' },
      { label: 'Đen bóng', primary: '#262C36', secondary: '#14181E' },
      { label: 'Đỏ đô', primary: '#8F2D2D', secondary: '#232830' },
    ],
  },
  {
    kind: 'car_suv', name: 'Ô tô SUV gia đình', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing',
    width: 1.98, depth: 4.78, height: 1.78, elevation: 0,
    primaryColor: '#3B4654', secondaryColor: '#1E232A', summary: '198×478 cm',
    description: 'Xe gầm cao 7 chỗ giúp ước lượng không gian cổng & lối xe.',
    colorPresets: [
      { label: 'Xanh thép', primary: '#3B4654', secondary: '#1E232A' },
      { label: 'Bạc sáng', primary: '#BDC4CC', secondary: '#22272F' },
      { label: 'Cát sa mạc', primary: '#A8967B', secondary: '#22272F' },
    ],
  },
  { kind: 'motorbike', name: 'Xe máy tay ga', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 0.72, depth: 1.88, height: 1.12, elevation: 0, primaryColor: '#C83E3B', secondaryColor: '#252B33', summary: '72×188 cm', description: 'Xe máy gọn gàng giúp sắp xếp chỗ để xe nhà phố.' },
  { kind: 'bicycle', name: 'Xe đạp thể thao', category: 'landscape', layerGroup: 'Cảnh quan & Xe', phase: 'furnishing', width: 0.56, depth: 1.72, height: 1.05, elevation: 0, primaryColor: '#2563EB', secondaryColor: '#22272E', summary: '56×172 cm', description: 'Xe đạp dựng dưới mái hiên hoặc hành lang bên.' },
];

export function getCatalogItem(kind: FurnitureKind | string): CatalogItemDef | undefined {
  return FURNITURE_CATALOG.find((item) => item.kind === kind);
}
