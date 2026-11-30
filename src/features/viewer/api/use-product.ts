import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import type { Product } from '@/domain/product'
import { type ApiClientError, apiFetch } from '@/shared/api/http'

export function useProduct(productId: string): UseQueryResult<Product, ApiClientError> {
  return useQuery<Product, ApiClientError>({
    queryKey: ['product', productId],
    queryFn: ({ signal }) => apiFetch<Product>(`/api/products/${encodeURIComponent(productId)}`, { signal }),
    // Product data does not change while the page is open.
    staleTime: Infinity,
  })
}
