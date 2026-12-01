alter table seller_chart_categories add column public_name varchar(300);

-- Preserve the stored chart measurements for existing categories, while giving
-- each category its own public identity and leaving its private name internal.
update seller_chart_categories category
   set public_name = coalesce(
       (select min(nullif(btrim(catalog.subcategory), ''))
          from brand_size_measurements catalog
         where catalog.seller_chart_category_id = category.id and catalog.active),
       'Custom garment'
   );

with chart_fields as (
    select catalog.size_chart_id,
           jsonb_object_agg(field.key, coalesce(catalog.raw_data -> 'customMeasurementLabels' ->> field.key,
               initcap(replace(field.key, '_', ' ')))) as labels
      from brand_size_measurements catalog
      cross join lateral jsonb_each(
          coalesce(catalog.raw_data -> 'measurements', '{}'::jsonb) ||
          coalesce(catalog.raw_data -> 'customMeasurementValues', '{}'::jsonb)
      ) field
     where catalog.seller_chart_category_id is not null and catalog.active
     group by catalog.size_chart_id
)
update brand_size_measurements catalog
   set clothing_type = 'custom:' || category.id,
       raw_data = (catalog.raw_data - 'customMeasurementLabels' - 'customMeasurementValues') ||
                  jsonb_build_object(
                      'clothingType', 'custom:' || category.id,
                      'garmentName', category.public_name,
                      'measurementDisplayNames', coalesce(fields.labels, '{}'::jsonb),
                      'measurements', coalesce(catalog.raw_data -> 'measurements', '{}'::jsonb) ||
                                     coalesce(catalog.raw_data -> 'customMeasurementValues', '{}'::jsonb),
                      'measurementKeys', coalesce((select jsonb_agg(key) from jsonb_object_keys(fields.labels) key), '[]'::jsonb),
                      'primaryMeasurementKeys', coalesce((select jsonb_agg(key) from jsonb_object_keys(fields.labels) key), '[]'::jsonb)
                  )
  from seller_chart_categories category
  left join brand_size_measurements member on member.seller_chart_category_id = category.id
  left join chart_fields fields on fields.size_chart_id = member.size_chart_id
 where catalog.catalog_id = member.catalog_id;

alter table seller_chart_categories
    alter column public_name set not null,
    drop column measurement_template;
