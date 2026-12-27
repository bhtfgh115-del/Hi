export interface GithubModelRepoPreset {
  id: string;
  repo: string;
  ref: string;
  label: string;
  category: 'Khronos' | 'pmndrs' | 'Archive';
  licenseNote: string;
  rawAllowed: boolean;
  description: string;
  examples: Array<{
    name: string;
    path: string;
    approxMb: string;
    license: string;
    group: string;
  }>;
}

/**
 * Curated, controlled GitHub model source registry.
 * Nothing is fetched automatically at startup; users explicitly select or paste
 * a URL/ref inside GithubModelBrowserModal and assets are cached into IndexedDB.
 */
export const GITHUB_MODEL_REPOS: GithubModelRepoPreset[] = [
  {
    id: 'khronos_sample_assets',
    repo: 'KhronosGroup/glTF-Sample-Assets',
    ref: 'main',
    label: 'Khronos glTF Sample Assets',
    category: 'Khronos',
    licenseNote: 'Kiểm tra LICENSE từng model trong thư mục Models/ (đa số CC-BY 4.0 / CC0).',
    rawAllowed: true,
    description: 'Bộ mẫu PBR chuẩn Khronos (nhánh main, thư mục Models/, biến thể glTF-Binary).',
    examples: [
      {
        name: 'SheenChair (ghế nỉ)',
        path: 'Models/SheenChair/glTF-Binary/SheenChair.glb',
        approxMb: '~4.0 MB',
        license: 'CC-BY 4.0',
        group: 'Phòng khách',
      },
      {
        name: 'LeatherSofa (sofa da)',
        path: 'Models/GlamVelvetSofa/glTF-Binary/GlamVelvetSofa.glb',
        approxMb: '~3.1 MB',
        license: 'CC-BY 4.0',
        group: 'Phòng khách',
      },
      {
        name: 'ToyCar (mô hình xe)',
        path: 'Models/ToyCar/glTF-Binary/ToyCar.glb',
        approxMb: '~5.2 MB',
        license: 'CC-BY 4.0',
        group: 'Decor',
      },
      {
        name: 'DiffuseTransmissionPlant',
        path: 'Models/DiffuseTransmissionPlant/glTF-Binary/DiffuseTransmissionPlant.glb',
        approxMb: '~5.5 MB',
        license: 'CC0 / CC-BY',
        group: 'Cây xanh',
      },
    ],
  },
  {
    id: 'pmndrs_market',
    repo: 'pmndrs/market',
    ref: 'main',
    label: 'pmndrs/market',
    category: 'pmndrs',
    licenseNote: 'Repo MIT, phần lớn model CC0 — vẫn nên kiểm tra thẻ license từng asset trước khi dùng thương mại.',
    rawAllowed: false,
    description: 'Kho tài nguyên 3D nhẹ cho Three.js / React Three Fiber (khuyến nghị tải thủ công .glb từ trang web / repo rồi nạp file local).',
    examples: [],
  },
  {
    id: 'pmndrs_assets',
    repo: 'pmndrs/assets',
    ref: 'main',
    label: 'pmndrs/assets',
    category: 'pmndrs',
    licenseNote: 'Gói asset CC0 cho hệ sinh thái Three.js / R3F.',
    rawAllowed: false,
    description: 'Ưu tiên cài/tải từ release hoặc npm package thay vì fetch raw từng file rời lẻ để tránh rate limit GitHub.',
    examples: [],
  },
  {
    id: 'khronos_archive',
    repo: 'KhronosGroupArchives/glTF-Sample-Models',
    ref: 'master',
    label: 'Khronos Archive (Legacy)',
    category: 'Archive',
    licenseNote: 'Kho lưu trữ cũ (archive) — chỉ dùng tham chiếu hoặc tải tay.',
    rawAllowed: false,
    description: 'Bản lưu trữ cũ của Khronos, nhiều asset đã được chuyển sang glTF-Sample-Assets.',
    examples: [],
  },
];

export const MAX_REMOTE_GLB_MB = 25;

export interface ParsedGithubRef {
  url: string;
  filename: string;
  sourceLabel: string;
  warning?: string;
}

/**
 * Parses either a direct HTTPS `.glb`/`.gltf` URL or shorthand `owner/repo@ref:path`
 * into a safe fetchable URL. Rejects non-HTTPS or unsupported extensions.
 */
export function parseGithubModelRef(rawInput: string): { parsed?: ParsedGithubRef; error?: string } {
  const input = rawInput.trim();
  if (!input) return { error: 'Vui lòng nhập URL .glb/.gltf hoặc cú pháp owner/repo@ref:path.' };

  // Shorthand: owner/repo@ref:path/to/file.glb
  const shortMatch = input.match(/^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)@([A-Za-z0-9_./-]+):(.+)$/);
  if (shortMatch) {
    const [, repo, ref, filePath] = shortMatch;
    const cleanPath = filePath.replace(/^\/+/, '');
    if (!/\.(glb|gltf)$/i.test(cleanPath)) {
      return { error: 'Đường dẫn phải kết thúc bằng .glb hoặc .gltf.' };
    }
    const filename = cleanPath.split('/').pop() || 'model.glb';
    return {
      parsed: {
        url: `https://raw.githubusercontent.com/${repo}/${ref}/${cleanPath}`,
        filename,
        sourceLabel: `${repo}@${ref}`,
        warning: repo.includes('Archives')
          ? 'Đây là kho archive cũ — nên ưu tiên KhronosGroup/glTF-Sample-Assets.'
          : undefined,
      },
    };
  }

  // Direct HTTPS URL
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    return { error: 'Định dạng không hợp lệ. Dùng URL https://...glb hoặc owner/repo@ref:path.glb.' };
  }
  if (u.protocol !== 'https:') {
    return { error: 'Chỉ hỗ trợ URL HTTPS an toàn.' };
  }
  // Convert github.com/owner/repo/blob/ref/path -> raw.githubusercontent.com/owner/repo/ref/path
  let finalUrl = u.toString();
  if (u.hostname === 'github.com') {
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length >= 5 && (parts[2] === 'blob' || parts[2] === 'raw')) {
      const [owner, repo, , ref, ...rest] = parts;
      finalUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${rest.join('/')}`;
    }
  }
  if (!/\.(glb|gltf)(\?.*)?$/i.test(finalUrl)) {
    return { error: 'Liên kết phải trỏ trực tiếp đến file .glb hoặc .gltf.' };
  }
  const filename = decodeURIComponent(finalUrl.split('?')[0].split('/').pop() || 'model.glb');
  return {
    parsed: {
      url: finalUrl,
      filename,
      sourceLabel: u.hostname,
    },
  };
}
