/** A publisher's shelf: its own quran-pm package source (GET /portal/shelves/). */
export interface ShelfOut {
  id: number;
  publisher_id: number;
  owner: string;
  slug: string;
  /** `<owner>/<shelf>`: consumers install its packages as `<address>/<asset slug>`. */
  address: string;
  name: string;
  description: string;
  is_suspended: boolean;
  suspension_reason: string;
  package_count: number;
  created_at: string;
}

export interface ShelfAssetOut {
  id: number;
  slug: string;
  name: string;
  category: string;
  status: string;
  in_cli: boolean;
}

export interface ShelfDetailOut extends ShelfOut {
  assets: ShelfAssetOut[];
}

export interface ShelfCreateIn {
  publisher_id: number;
  slug: string;
  name: string;
  description: string;
}

export interface ShelfUpdateIn {
  name?: string;
  description?: string;
}
