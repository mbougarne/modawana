import { useI18n, type Locale } from '@ui';
import {
  contributionKey,
  localizedContribution,
  useExtensionCatalog,
} from '../../../features/owner/ExtensionCatalog';

export function useBuilderRecipes(contentLocale: Locale) {
  const { locale } = useI18n();
  const { items } = useExtensionCatalog();
  return items.flatMap((item) => {
    const { recipe, target } = item;
    if (
      item.kind !== 'builder_recipe' ||
      !recipe ||
      (target !== 'section' && target !== 'template')
    ) {
      return [];
    }
    const doc = recipe.documents[contentLocale] ?? recipe.documents.en;
    return [
      {
        key: contributionKey(item),
        target,
        title: localizedContribution(item.label, locale),
        description: localizedContribution(recipe.description, locale),
        blocks: doc.blocks,
      },
    ];
  });
}
