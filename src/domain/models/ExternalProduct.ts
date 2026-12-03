export interface ExternalProduct {
  id: number;
  title: string;
  description: string;
  category: string;
  price: number;
  discountPercentage?: number;
  rating?: number;
  stock?: number;
  brand?: string;
  thumbnail: string;
  images?: string[];
}

export interface DummyJsonProductsResponse {
  products: ExternalProduct[];
  total: number;
  skip: number;
  limit: number;
}
