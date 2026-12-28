-- Migration 018: Compulsory cover image and description for training programmes

ALTER TABLE training_courses ADD COLUMN IF NOT EXISTS image_data_url TEXT;
ALTER TABLE training_courses ADD COLUMN IF NOT EXISTS description TEXT;
