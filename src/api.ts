export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (token) {
    mergedHeaders['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...rest,
    headers: mergedHeaders,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  token: string | null,
  onProgress?: (pct: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as T);
      } else {
        reject(new Error(typeof data.error === 'string' ? data.error : `Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file.'));
    xhr.send(formData);
  });
}

export function formatMoney(amount: number): string {
  const num = Number(amount || 0);
  const isWhole = Math.abs(num - Math.round(num)) < 0.005;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export const STUDIO_IMAGE_PRESETS = [
  {
    label: 'Editorial Campaign Look',
    url: '/src/assets/images/hero_nimo_editorial_1796476588953.jpg',
  },
  {
    label: 'Shirts & T-Shirts Studio',
    url: '/src/assets/images/product_shirts_tshirts_1796476589200.jpg',
  },
  {
    label: 'Selvedge Jeans & Trousers',
    url: '/src/assets/images/product_jeans_pants_1796476588669.jpg',
  },
  {
    label: 'Sneakers & Chelsea Boots',
    url: '/src/assets/images/product_shoes_footwear_1796476589276.jpg',
  },
  {
    label: 'Bags, Watch & Accessories',
    url: '/src/assets/images/product_fashion_accessories_1796476589772.jpg',
  },
  {
    label: 'Street Trench Lookbook',
    url: '/src/assets/images/lookbook_reel_portrait_1796476590382.jpg',
  },
];
