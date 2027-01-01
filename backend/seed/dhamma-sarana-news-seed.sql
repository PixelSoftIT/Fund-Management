-- Dhamma Sarana Temple: News and notices only. Run after the app has started once (it creates the tables).
-- ---------------------------------------------------------------------------
-- News and notices shown on the public News page (paraphrased from the temple's current website).
-- Safe to re-run: it replaces the news_posts table contents.
-- ---------------------------------------------------------------------------
DELETE FROM news_posts;
INSERT INTO news_posts (category, title, body, imageUrl, publishedOn, isPublished, createdAtUtc) VALUES
('News', 'Dhamma talks during the 2024 rains retreat',
 'A series of Dhamma talks was held throughout the rains retreat, together with a series of pujas for the 28 Buddhas.',
 NULL, '2024-07-01', 1, UTC_TIMESTAMP(3)),
('News', 'Covid-19 assistance for Dehiattakandiya Base Hospital',
 'The Buddhist Sri Lankan Association of Victoria provided Covid-19 assistance to Dehiattakandiya Base Hospital in Sri Lanka, delivered through AUSLMAT.',
 NULL, '2021-12-15', 1, UTC_TIMESTAMP(3)),
('News', 'Non-rebreather masks donated to Ragama Teaching Hospital',
 'Non-rebreather masks were donated to Ragama Teaching Hospital using temple funds and money from another source, delivered through AUSLMAT.',
 NULL, '2021-09-01', 1, UTC_TIMESTAMP(3)),
('News', 'Funding from Dhamma Sarana Vihara to combat Covid-19 in Sri Lanka',
 'A ventilator (Airvo) funded by the Association was handed to Chilaw Hospital. The remaining AUD 312 went toward masks for the Kalubowila and Ragama hospitals, which urgently needed them.',
 NULL, '2021-08-16', 1, UTC_TIMESTAMP(3)),
('News', 'The temple and Sunday School made highly secure',
 'A $130,700 Safer Community grant paid for a main gate, perimeter fencing, CCTV, security lamps and a public address system. The new automated gate can be locked at night.',
 'https://dhammasarana.org.au/wp-content/uploads/2021/06/IMG_2783.jpg', '2021-05-15', 1, UTC_TIMESTAMP(3)),
('Notice', 'Waste management: let us keep our temple clean',
 'Please take your leftover offerings and rubbish with you when you leave.',
 NULL, NULL, 1, UTC_TIMESTAMP(3)),
('Notice', 'Message to all devotees',
 'Personal fundraising on the temple''s behalf is not allowed. Anyone organising an event or fundraiser for the temple should go through the Treasurer or a Committee Member, and contributions go to the nominated BSAV bank account.',
 NULL, NULL, 1, UTC_TIMESTAMP(3)),
('Notice', 'No recording or broadcasting of social media activity',
 'Recording or broadcasting social media activity on the temple premises is not allowed without authorisation.',
 NULL, NULL, 1, UTC_TIMESTAMP(3));
