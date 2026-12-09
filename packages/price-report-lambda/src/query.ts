import { type Region } from '@common/models';

export const query = (region: Region, stage: string) => `
WITH versioned_prices AS (
  SELECT
    productMerchantUrl,
    price,
    availability,
    _fivetran_synced,
    updatedBy,
    region,
    LAG(price) OVER (PARTITION BY productMerchantUrl ORDER BY _fivetran_synced) AS previous_price,
    LAG(availability) OVER (PARTITION BY productMerchantUrl ORDER BY _fivetran_synced) AS previous_availability,
  FROM \`datatech-fivetran.affiliate_product_directory_${stage.toLowerCase()}.affiliate-product-directory-pricing-${stage}\`
)
SELECT
  productMerchantUrl,
  previous_price,
  price AS current_price,
  previous_availability,
  availability AS current_availability,
  _fivetran_synced AS syncDate
FROM versioned_prices
WHERE _fivetran_synced >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 24 HOUR)
  AND updatedBy IS DISTINCT FROM 'manualOverride'
  AND (previous_price IS DISTINCT FROM price OR previous_availability IS DISTINCT FROM availability)
  AND region = '${region}'
ORDER BY _fivetran_synced DESC;`;
