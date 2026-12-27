import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import type { CustomModelAsset } from '../types/plan';
import {
  GITHUB_MODEL_REPOS,
  MAX_REMOTE_GLB_MB,
  parseGithubModelRef,
} from '../data/githubModelSources';
import { saveCustomModel } from '../three/customModels';

interface GithubModelBrowserModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (asset: CustomModelAsset) => void;
}

/**
 * Controlled modal for browsing curated GitHub 3D model repos or importing
 * an explicit HTTPS `.glb/.gltf` URL or `owner/repo@ref:path` into IndexedDB.
 * Performs strict size/status/timeout guards and warns about CORS & rate limits.
 */
export const GithubModelBrowserModal: React.FC<GithubModelBrowserModalProps> = ({
  open,
  onClose,
  onSaved,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | 'Khronos' | 'pmndrs' | 'Archive'>('all');
  const [refInput, setRefInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const filteredRepos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GITHUB_MODEL_REPOS.filter((r) => {
      if (category !== 'all' && r.category !== category) return false;
      if (!q) return true;
      return (
        r.label.toLowerCase().includes(q) ||
        r.repo.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.examples.some((ex) => ex.name.toLowerCase().includes(q) || ex.group.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  if (!open) return null;

  const downloadAndCache = async (rawRef: string, displayName?: string) => {
    setStatusMsg(null);
    const { parsed, error } = parseGithubModelRef(rawRef);
    if (error || !parsed) {
      setStatusMsg({ kind: 'error', text: error || 'Đường dẫn không hợp lệ.' });
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch(parsed.url, { signal: controller.signal, mode: 'cors' });
      if (!resp.ok) {
        if (resp.status === 403 || resp.status === 429) {
          throw new Error(`GitHub giới hạn tần suất (HTTP ${resp.status}). Hãy tải file .glb về máy rồi nhập thủ công.`);
        }
        if (resp.status === 404) {
          throw new Error('Không tìm thấy file (HTTP 404). Kiểm tra lại nhánh/ref hoặc đường dẫn.');
        }
        throw new Error(`Không tải được model (HTTP ${resp.status}).`);
      }
      const cl = Number(resp.headers.get('content-length') || 0);
      if (cl > MAX_REMOTE_GLB_MB * 1024 * 1024) {
        throw new Error(`File quá lớn (${(cl / 1048576).toFixed(1)} MB > giới hạn ${MAX_REMOTE_GLB_MB} MB).`);
      }
      const blob = await resp.blob();
      if (blob.size > MAX_REMOTE_GLB_MB * 1024 * 1024) {
        throw new Error(`File quá lớn (${(blob.size / 1048576).toFixed(1)} MB > giới hạn ${MAX_REMOTE_GLB_MB} MB).`);
      }
      if (blob.size < 128) {
        throw new Error('Dữ liệu tải về quá nhỏ — có thể link không phải file .glb/.gltf thật.');
      }
      const asset = await saveCustomModel(displayName || parsed.filename, blob, parsed.sourceLabel);
      onSaved(asset);
      setStatusMsg({
        kind: 'ok',
        text: `Đã lưu cục bộ "${asset.name}" (${(blob.size / 1048576).toFixed(1)} MB) vào IndexedDB để dùng offline.`,
      });
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Hết thời gian chờ (15s). Kiểm tra mạng hoặc tải file thủ công.'
          : err instanceof TypeError
          ? 'Bị chặn CORS hoặc lỗi mạng khi tải trực tiếp. Hãy tải file .glb về máy rồi dùng Import local.'
          : err instanceof Error
          ? err.message
          : 'Lỗi tải model không xác định.';
      setStatusMsg({ kind: 'error', text: msg });
    } finally {
      window.clearTimeout(timer);
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] max-h-[88vh] flex flex-col rounded-2xl border border-[#DCE1E8] bg-white shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[#E2E6EC] px-4 py-3">
          <div>
            <h2 className="text-[14px] font-bold text-[#171E29]">Kho mô hình 3D từ GitHub (có kiểm soát)</h2>
            <p className="text-[11px] text-[#64748B]">
              Chỉ tải khi bạn bấm — lưu vào IndexedDB để dùng offline, không tự fetch lúc mở app.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Warning strip */}
        <div className="flex items-start gap-2 bg-amber-50 border-b border-amber-200 px-4 py-2 text-[10.5px] text-amber-900">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
          <span>
            Lưu ý: Một số URL có thể bị <b>CORS</b>, <b>GitHub rate limit</b> (HTTP 403/429), sai <b>scale/pivot</b> (cần chỉnh lại trong Inspector) hoặc yêu cầu kiểm tra <b>license</b> từng model.
          </span>
        </div>

        {/* Direct URL / owner/repo@ref:path input */}
        <div className="px-4 py-3 border-b border-[#EEF1F5] bg-[#F8FAFC] space-y-2">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={refInput}
              onChange={(e) => setRefInput(e.target.value)}
              placeholder="Dán URL https://...glb hoặc owner/repo@ref:path/to/model.glb"
              className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-[11.5px] outline-none focus:border-[#1E5EFF]"
            />
            <button
              type="button"
              disabled={loading || !refInput.trim()}
              onClick={() => downloadAndCache(refInput)}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-[#1E5EFF] px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#174CD6] disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Tải &amp; Lưu
            </button>
          </div>

          {statusMsg && (
            <div
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] ${
                statusMsg.kind === 'ok'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border border-red-200 text-red-700'
              }`}
            >
              {statusMsg.kind === 'ok' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}
        </div>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-[#EEF1F5]">
          <div className="flex items-center gap-1.5 flex-1 min-w-[160px] rounded-lg border border-[#DCE1E8] px-2.5 py-1 bg-white">
            <Search className="w-3.5 h-3.5 text-[#64748B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Lọc repo hoặc model..."
              className="flex-1 text-[11.5px] outline-none"
            />
          </div>
          <div className="flex items-center gap-1">
            {(['all', 'Khronos', 'pmndrs', 'Archive'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-md px-2 py-1 text-[10.5px] font-medium ${
                  category === cat ? 'bg-[#171E29] text-white' : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]'
                }`}
              >
                {cat === 'all' ? 'Tất cả' : cat}
              </button>
            ))}
          </div>
        </div>

        {/* Repo list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 studio-scroll">
          {filteredRepos.map((r) => (
            <div key={r.id} className="rounded-xl border border-[#DCE1E8] bg-white p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12.5px] font-bold text-[#171E29]">{r.label}</span>
                    <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#475569]">
                      {r.category}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono-num text-[#64748B]">{r.repo} ({r.ref})</div>
                </div>
                <a
                  href={`https://github.com/${r.repo}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCE1E8] px-2 py-1 text-[10.5px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
                >
                  GitHub <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <p className="text-[11px] text-[#475569]">{r.description}</p>
              <div className="text-[10px] text-amber-800 bg-amber-50 rounded px-2 py-1">
                License: {r.licenseNote}
              </div>

              {r.examples.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                  {r.examples.map((ex) => (
                    <div
                      key={ex.path}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-[#171E29] truncate">{ex.name}</div>
                        <div className="text-[9.5px] text-[#64748B]">
                          {ex.group} · {ex.approxMb} · {ex.license}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => downloadAndCache(`${r.repo}@${r.ref}:${ex.path}`, ex.name)}
                        className="shrink-0 rounded-md bg-[#1E5EFF] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#174CD6] disabled:opacity-50"
                      >
                        Lưu
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
