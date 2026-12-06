-- 시각 회귀 테스트용 시드 (scripts/visual/run.sh 가 마이그레이션 후 적용).
-- 브랜드 3 · 계정 12 · 게시물 126 · 광고 24 · 수집 72. 날짜는 실행 시점 기준 상대값.
select setseed(0.42);
insert into brands (id, name, slug) values
 ('00000000-0000-0000-0000-000000000001','Anua アヌア','anua'),
 ('00000000-0000-0000-0000-000000000002','VT Cosmetics','vt-cosmetics'),
 ('00000000-0000-0000-0000-000000000003','Torriden トリデン','torriden');
insert into brand_accounts (id, brand_id, platform, handle)
select ('00000000-0000-0000-0001-0000000000'||b||p)::uuid, ('00000000-0000-0000-0000-00000000000'||b)::uuid, pl::platform, '@brand'||b||'_'||pl
from generate_series(1,3) b, (values (1,'instagram'),(2,'meta_ads'),(3,'tiktok'),(4,'twitter')) v(p,pl);
insert into account_metrics_daily (brand_account_id, date, followers, following, posts_count, engagement_rate_30d)
select ba.id, current_date - d, (10000*row_number() over (partition by d order by ba.id)) + (30-d)*137, 100, 300+(30-d), 0.012 + (d%5)*0.002
from brand_accounts ba, generate_series(0,29) d where ba.platform in ('instagram','tiktok','twitter');
insert into posts (id, brand_account_id, platform_post_id, caption, format, permalink, posted_at)
select gen_random_uuid(), ba.id, ba.handle||'_'||i, '테스트 캡션 '||i||' — 신제품 세럼 리뷰 #스킨케어 #kbeauty', (array['image','video','carousel'])[1+i%3]::ad_format, null, now() - (i||' days')::interval - (i*37||' minutes')::interval - (right(ba.id::text,2)::int||' seconds')::interval
from brand_accounts ba, generate_series(1,14) i where ba.platform in ('instagram','tiktok','twitter');
insert into post_metrics_daily (post_id, date, likes, comments, views, shares, saves)
select p.id, current_date - d, 100 + (abs(hashtext(p.platform_post_id)) % 5000) + d*3, 10 + abs(hashtext(p.platform_post_id)) % 300, 1000 + abs(hashtext(p.platform_post_id)) % 90000, 5, 7
from posts p, generate_series(0,2) d;
insert into ads (id, brand_account_id, platform_ad_id, ad_copy, format, destination_url, landing_domain, first_seen, last_seen, is_active, days_active, raw)
select gen_random_uuid(), ba.id, ba.handle||'_ad'||i, '광고 카피 '||i||' — 지금 20% 할인, 한정 수량', (array['image','video','carousel'])[1+i%3]::ad_format, 'https://example.jp/p/'||i, 'example.jp', current_date - (i*4), current_date - (i%3), i%4<>0, i*4, jsonb_build_object('collationCount', (i%4)+1)
from brand_accounts ba, generate_series(1,8) i where ba.platform='meta_ads';
-- 브리핑용: _ad1·_ad2 는 오늘 처음 관측(신규), _ad8 은 오늘 꺼짐(was_active=false), 나머지는 최근 7일 관측.
insert into ad_presence_daily (ad_id, date, was_active)
select a.id, current_date - d, not (a.platform_ad_id ~ '_ad8$' and d = 0)
from ads a, generate_series(0,6) d
where not (a.platform_ad_id ~ '_ad[12]$' and d > 0);
insert into collection_runs (brand_account_id, platform, apify_run_id, status, item_count, error, started_at, finished_at)
select ba.id, ba.platform, 'run_'||i||ba.handle, (array['done','done','error','done'])[1+i%4]::run_status, 20+i, case when i%4=2 then 'actor failed' end, now() - (i||' hours')::interval, now() - (i||' hours')::interval + interval '3 minutes'
from brand_accounts ba, generate_series(1,6) i;
-- 브리핑 신규 게시물 기준(직전 수집)용: SNS 계정의 하루 전 성공 수집.
insert into collection_runs (brand_account_id, platform, apify_run_id, status, item_count, started_at, finished_at)
select ba.id, ba.platform, 'prev_'||ba.handle, 'done', 20, now() - interval '25 hours', now() - interval '25 hours' + interval '3 minutes'
from brand_accounts ba where ba.platform <> 'meta_ads';
-- 소재 이미지(공개 브랜드 배너): 일부 광고·게시물만 — 이미지 없는 카드 폴백도 함께 보이도록.
insert into media_assets (owner_type, owner_id, original_url, kind)
select 'ad', a.id, (array['/brand-banners/anua.jpg','/brand-banners/vt-cosmetics.jpg','/brand-banners/manyo.jpg','/brand-banners/medicube.png'])[1 + abs(hashtext(a.platform_ad_id)) % 4], 'image'
from ads a where a.platform_ad_id ~ '_ad(1|5|6)$';
insert into media_assets (owner_type, owner_id, original_url, kind)
select 'post', p.id, (array['/brand-banners/aestura.png','/brand-banners/sk-ii.jpg','/brand-banners/cezanne.jpg','/brand-banners/kate-tokyo.png'])[1 + abs(hashtext(p.platform_post_id)) % 4], 'image'
from posts p where p.platform_post_id ~ '_(1|3|5)$';
