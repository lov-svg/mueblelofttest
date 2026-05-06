import { Link } from "react-router-dom";
import { resolveProductImage, withImageWidth } from "@/lib/productImages";
import { formatPrice } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { isSaleActive } from "@/lib/salePrice";

export type ProductCardData = {
  id: string;
  slug: string;
  name: string;
  short_description: string | null;
  base_price: number;
  sale_price?: number | null;
  sale_starts_at?: string | null;
  sale_ends_at?: string | null;
  images: string[];
  totalStock?: number;
};

export const ProductCard = ({ product }: { product: ProductCardData }) => {
  const outOfStock = product.totalStock !== undefined && product.totalStock <= 0;
  const img = withImageWidth(resolveProductImage(product.images?.[0]), 800);
  const onSale = isSaleActive(product.sale_price, product.sale_starts_at, product.sale_ends_at);
  const discountPct =
    onSale && product.sale_price
      ? Math.round((1 - Number(product.sale_price) / Number(product.base_price)) * 100)
      : 0;

  return (
    <Link
      to={`/producto/${product.slug}`}
      className="group block animate-fade-in"
    >
      <div className="product-card-img relative rounded-lg shadow-card-soft">
        <img
          src={img}
          alt={product.name}
          loading="lazy"
          width={1024}
          height={1280}
          className="h-full w-full object-cover"
        />
        {outOfStock && (
          <Badge
            variant="secondary"
            className="absolute left-3 top-3 bg-foreground/85 text-background"
          >
            Agotado
          </Badge>
        )}
        {!outOfStock && onSale && discountPct > 0 && (
          <Badge className="absolute left-3 top-3 bg-destructive text-destructive-foreground">
            -{discountPct}%
          </Badge>
        )}
      </div>
      <div className="mt-4 space-y-1">
        <h3 className="font-display text-lg leading-tight transition-colors group-hover:text-primary">
          {product.name}
        </h3>
        {product.short_description && (
          <p className="line-clamp-1 text-sm text-muted-foreground">
            {product.short_description}
          </p>
        )}
        {onSale ? (
          <p className="flex items-baseline gap-2 pt-1">
            <span className="text-base font-semibold text-destructive">
              {formatPrice(Number(product.sale_price))}
            </span>
            <span className="text-sm text-muted-foreground line-through">
              {formatPrice(product.base_price)}
            </span>
          </p>
        ) : (
          <p className="pt-1 text-base font-semibold">{formatPrice(product.base_price)}</p>
        )}
      </div>
    </Link>
  );
};
