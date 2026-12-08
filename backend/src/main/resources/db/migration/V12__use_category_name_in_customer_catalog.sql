update brand_size_measurements chart
   set raw_data = jsonb_set(chart.raw_data, '{garmentName}', to_jsonb(category.name::text))
  from seller_chart_categories category
 where chart.seller_chart_category_id = category.id
   and chart.seller_app_user_id = category.seller_app_user_id;

alter table seller_chart_categories drop column if exists public_name;
