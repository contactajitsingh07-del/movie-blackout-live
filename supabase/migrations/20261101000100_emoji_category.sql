-- Commit the new enum value before using it in the Emoji Guess pack.
alter type public.industry add value if not exists 'Emoji';
