# Hướng dẫn tối ưu 5 mô hình `.glb` nặng nhất (`~49.6 MB` → mục tiêu `< 2–3 MB / file`)

Ứng dụng HomePlan 3D hiện đã chuyển sang **lazy-load theo nhu cầu** qua `src/engine/assetLoader.ts` (không tải trước khi mở app hoặc `tpl_blank`). Tuy nhiên, để chạy mượt và tiết kiệm RAM/dữ liệu trên điện thoại khi người dùng đặt mô hình thật, nên nén 5 file nặng nhất dưới đây trong `/public/models/`.

## 1. Danh sách 5 file mục tiêu

| Tệp | Hiện tại | Mục tiêu sau nén | Ghi chú PBR cần giữ |
| :--- | ---: | ---: | :--- |
| `car_concept.glb` | 12.0 MB | ≤ 2.5–3.0 MB | Clearcoat, metallic/roughness sơn xe, kính |
| `commercial_fridge.glb` | 9.7 MB | ≤ 2.0–2.5 MB | Kính, kim loại inox xước, normal map |
| `leather_sofa.glb` | 9.7 MB | ≤ 2.0–2.5 MB | Normal/roughness vân da & khung gỗ |
| `lantern.glb` | 9.2 MB | ≤ 1.8–2.2 MB | Kính, đồng/kim loại, emissive đèn |
| `scatter_plant.glb` | 9.0 MB | ≤ 2.0–2.5 MB | Alpha cutout lá cây, độ nhám đất nung |

*(Ngoài ra 3 file `barn_lamp.glb` 7.5 MB, `monstera_plant.glb` 5.5 MB, `toy_car.glb` 5.2 MB cũng có thể áp dụng cùng lệnh nếu cần.)*

## 2. Sao lưu bản gốc trước khi nén (bắt buộc)

Luôn giữ bản gốc ngoài thư mục build để có thể nén lại khi đổi chất lượng:

```bash
mkdir -p backups/models_originals
cp public/models/car_concept.glb \
   public/models/commercial_fridge.glb \
   public/models/leather_sofa.glb \
   public/models/lantern.glb \
   public/models/scatter_plant.glb \
   backups/models_originals/
```

> Lưu ý: không để thư mục backup bên trong `public/` để tránh Vite copy thừa vào `dist/`.

## 3. Cài đặt `gltf-transform` CLI

```bash
npm install -g @gltf-transform/cli
```

Hoặc dùng trực tiếp qua `npx @gltf-transform/cli ...` mà không cần cài toàn cục.

## 4. Lệnh nén khuyến nghị: Draco + WebP (giữ chuẩn PBR)

Cân bằng tốt nhất giữa dung lượng nhỏ và độ sắc nét PBR (tự động resize texture tối đa `1024×1024`, giữ nguyên normal/roughness/metallic/emissive):

```bash
for f in car_concept commercial_fridge leather_sofa lantern scatter_plant; do
  npx @gltf-transform/cli optimize \
    "backups/models_originals/${f}.glb" \
    "public/models/${f}.glb" \
    --compress draco \
    --texture-compress webp \
    --texture-size 1024 \
    --simplify false
done
```

### Biến thể cho từng file nếu vẫn vượt `2.5–3 MB`
- Với **cây lá / vật thể nhỏ** (`scatter_plant`, `lantern`): hạ texture xuống `512` nếu vẫn lớn:
  ```bash
  npx @gltf-transform/cli optimize \
    backups/models_originals/scatter_plant.glb \
    public/models/scatter_plant.glb \
    --compress draco \
    --texture-compress webp \
    --texture-size 512 \
    --weld true \
    --join true
  ```
- Với **siêu xe / sofa da** (`car_concept`, `leather_sofa`): có thể bật simplify nhẹ giữ dáng:
  ```bash
  npx @gltf-transform/cli optimize \
    backups/models_originals/car_concept.glb \
    public/models/car_concept.glb \
    --compress draco \
    --texture-compress webp \
    --texture-size 1024 \
    --simplify true \
    --simplify-ratio 0.65 \
    --simplify-error 0.002
  ```

### Tùy chọn nâng cao: KTX2 / Basis Universal (giảm VRAM GPU trên mobile)
Chỉ dùng khi đã cài `ktx` / `toktx` trên máy:

```bash
npx @gltf-transform/cli uastc \
  backups/models_originals/car_concept.glb \
  public/models/car_concept.glb \
  --level 2 --rdo --zstd 18
```

*(Decoder fallback trong `src/engine/assetLoader.ts` đã cấu hình sẵn cả `DRACOLoader` và `KTX2Loader` với timeout `6000 ms` và tự fallback về `GLTFLoader` thuần nếu CDN bị chặn.)*

## 5. Kiểm tra & cập nhật metadata sau khi nén

1. Kiểm tra dung lượng mới:
   ```bash
   ls -lh public/models/
   ```
2. Kiểm tra từng file bằng `gltf-transform inspect`:
   ```bash
   npx @gltf-transform/cli inspect public/models/car_concept.glb
   ```
3. Mở HomePlan 3D trên trình duyệt:
   - Đặt từng mô hình vừa nén vào sân / phòng khách.
   - Kiểm tra: kính/kim loại không bị đen, vân da/gỗ không mất, lá cây không vỡ viền alpha, pivot đáy chạm sàn chuẩn.
4. Cập nhật lại trường `sizeMb` tương ứng trong `src/three/customModels.ts` (`BUILTIN_GLB_MODELS`) để badge cảnh báo trong `CatalogPanel.tsx` phản ánh đúng dung lượng mới.
