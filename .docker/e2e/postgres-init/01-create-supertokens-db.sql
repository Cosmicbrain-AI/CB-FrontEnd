-- Create an isolated database for SuperTokens so drizzle-kit push can manage
-- only the application schema in cb_e2e without interactive rename prompts.

CREATE DATABASE cb_e2e_supertokens;

