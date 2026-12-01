"use client";

import * as React from "react";
import Link from "next/link";
import { Heart, Star, ShieldCheck, Truck } from "lucide-react";

import { cn } from "@/lib/utils";
import { optimizeCloudinaryUrl } from "@/lib/imageUtils";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { useBulkInquiry } from "@/components/bulk-inquiry-provider";

interface ProductCardProps extends React.HTMLAttributes<HTMLDivElement> {
  id?: string;
  imageUrl: string;
  title: string;
  rating: number;
  ratingsCount: number;
  reviewsCount: number;
  specifications: string[];
  price: number;
  originalPrice: number;
  isAssured: boolean;
  exchangeOffer: string;
  bankOffer?: string;
  href?: string;
  variantsCount?: number;
  colorsCount?: number;
  priority?: boolean;
}

const ProductCard = React.forwardRef<HTMLDivElement, ProductCardProps>(
  (
    {
      id,
      className,
      imageUrl,
      title,
      rating,
      ratingsCount,
      reviewsCount,
      specifications,
      price,
      originalPrice,
      isAssured,
      exchangeOffer,
      bankOffer,
      href,
      variantsCount,
      colorsCount,
      priority = false,
      ...props
    },
    ref
  ) => {
    const [isWishlisted, setIsWishlisted] = React.useState(false);
    useBulkInquiry();

    const formatNumber = (num: number) =>
      new Intl.NumberFormat("en-IN").format(num);

    const discount = originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;
    const optimizedImageUrl = optimizeCloudinaryUrl(imageUrl, { width: 480 }) || "/placeholder.png";

    return (
      <div
        ref={ref}
        className={cn(
          "relative bg-background text-foreground border-b md:border-b-0 md:border md:rounded-lg w-full py-4 md:p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg",
          className
        )}
        {...props}
      >
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 right-0 md:right-2 rounded-full z-10"
          onClick={() => setIsWishlisted(!isWishlisted)}
          aria-label="Toggle Wishlist"
        >
          <Heart
            className={cn(
              "h-5 w-5 text-muted-foreground transition-colors",
              isWishlisted && "fill-red-500 text-red-500"
            )}
          />
        </Button>

        <Link href={href || "#"} className="block w-full h-full cursor-pointer">
          <div className="grid grid-cols-[110px_1fr] md:grid-cols-[1fr_2fr_1.5fr] gap-3 md:gap-6 items-start">
            {/* Column 1: Image & Compare */}
            <div className="flex flex-col items-center gap-2 md:gap-4 col-span-1">
              <div className="relative w-full aspect-[3/4] md:aspect-square max-w-[110px] md:max-w-[200px] mx-auto bg-white rounded-md md:rounded-lg p-1 md:p-2 flex items-center justify-center overflow-hidden">
                <img
                  src={optimizedImageUrl}
                  alt={title}
                  width={200}
                  height={200}
                  loading={priority ? "eager" : "lazy"}
                  decoding="async"
                  className="max-h-full max-w-full w-auto h-auto object-contain mix-blend-multiply"
                />
              </div>
              <div className="hidden md:flex items-center space-x-2 self-start md:self-center pt-2 md:pt-4" onClick={(e) => e.preventDefault()}>
                <Checkbox id={`compare-${title}`} />
                <label
                  htmlFor={`compare-${title}`}
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Add to Compare
                </label>
              </div>
            </div>

            {/* Mobile wrapper for details and pricing */}
            <div className="flex flex-col gap-1.5 md:contents">
              {/* Column 2: Product Details */}
              <div className="flex flex-col gap-1 md:gap-3 pr-8 md:pr-0">
                <h2 className="text-[15px] sm:text-base md:text-[17px] font-semibold text-foreground line-clamp-2 leading-snug hover:text-primary cursor-pointer">{title}</h2>
                <div className="flex items-center gap-1.5 text-xs md:text-sm text-muted-foreground">
                  {ratingsCount > 0 ? (
                    <>
                      <div className="bg-emerald-600 text-white px-1.5 py-0.5 rounded-sm flex items-center gap-0.5 font-bold text-[10px] md:text-xs">
                        <span>{rating.toFixed(1)}</span>
                        <Star className="h-2.5 w-2.5 fill-white text-white" />
                      </div>
                      <span className="text-[11px] md:text-sm">
                        ({formatNumber(ratingsCount)})
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] md:text-xs text-muted-foreground/75">
                      No ratings yet
                    </span>
                  )}
                  {isAssured && (
                    <div className="flex items-center gap-0.5 ml-1">
                      <ShieldCheck className="h-3.5 w-3.5 md:h-4 md:w-4 text-blue-600" fill="currentColor" stroke="white" strokeWidth={1.5} />
                      <span className="font-bold italic text-blue-700 dark:text-blue-400 text-[10px] md:text-xs leading-none tracking-tight">
                        Assured
                      </span>
                    </div>
                  )}
                </div>
                <ul className="hidden md:block space-y-2 text-sm list-disc list-inside text-muted-foreground pt-2">
                  {specifications.map((spec, index) => (
                    <li key={index}>{spec}</li>
                  ))}
                </ul>
              </div>

              {/* Column 3: Pricing & Actions */}
              <div className="flex flex-col gap-0.5 md:gap-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-green-600 font-semibold text-[13px] md:text-sm flex items-center">
                    ↓{discount}%
                  </span>
                  <span className="text-muted-foreground line-through text-[13px] md:text-sm">
                    ₹{formatNumber(originalPrice)}
                  </span>
                  <h3 className="text-base md:text-3xl font-semibold">₹{formatNumber(price)}</h3>
                </div>
                <p className="text-[11px] md:text-sm text-slate-600 dark:text-slate-400 mt-0.5">Upto ₹{exchangeOffer} Off on Exchange</p>
                {bankOffer && (
                  <p className="text-[11px] md:text-sm font-medium text-green-600">
                    {bankOffer}
                  </p>
                )}
                <p className="text-[11px] md:text-sm text-slate-600 mt-0.5 flex items-center gap-1">
                  <Truck className="h-3 w-3 md:h-4 md:w-4" />
                  <span className="font-bold italic text-black dark:text-white">EXPRESS</span> Delivery tomorrow
                </p>

                {(variantsCount && variantsCount > 0) || (colorsCount && colorsCount > 0) ? (
  <div className="mt-2 md:mt-3 flex flex-col items-start gap-1.5">

    {variantsCount && variantsCount > 0 && (
      <span className="inline-block text-[11px] md:text-xs font-semibold text-blue-600 bg-blue-50 dark:bg-blue-900/30 px-2 py-1 rounded cursor-pointer hover:bg-blue-100 transition-colors">
        View all {variantsCount} variants &rarr;
      </span>
    )}

    {colorsCount && colorsCount > 0 && (
      <span className="inline-block text-[11px] md:text-xs font-semibold text-purple-600 bg-purple-50 dark:bg-purple-900/30 px-2 py-1 rounded">
        Available in {colorsCount} colours
      </span>
    )}

  </div>
) : null}
              </div>
            </div>
          </div>
        </Link>
      </div>
    );
  }
);

ProductCard.displayName = "ProductCard";

export { ProductCard };
