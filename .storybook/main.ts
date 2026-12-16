import type { StorybookConfig } from "@storybook-astro/framework";
import { react } from "@storybook-astro/framework/integrations";
import tailwindcss from "@tailwindcss/vite";

const config: StorybookConfig = {
  framework: {
    name: "@storybook-astro/framework",
    options: {
      renderMode: "static",
      integrations: [react()],
    },
  },
  stories: ["../src/presentation/**/*.stories.{tsx,jsx,astro}"],
  addons: ["@chromatic-com/storybook"],
  staticDirs: ["../public"],
  viteFinal: (config) => {
    return {
      ...config,
      plugins: [...(config.plugins ?? []), tailwindcss()],
      resolve: {
        ...config.resolve,
        // Vite / Astro ではネイティブで tsconfig のパス解決をサポートしています
        // @ts-ignore - Storybook の ViteConfig 型定義に未反映の場合があるため
        tsconfigPaths: true,
      },
    };
  },
};

export default config;
