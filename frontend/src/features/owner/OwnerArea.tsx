import { StoreWorkspace } from './StoreWorkspace';
import { ProductEditor } from './ProductEditor';
import { EditorialSettings } from './EditorialSettings';
import { AnalyticsPage } from './AnalyticsPage';
import { FormsPage } from './FormsPage';
import { SocialPublishing } from './SocialPublishing';
import { Portability } from './Portability';
import { Plugins } from './Plugins';
import { PluginPackage } from './PluginPackage';
import { PluginWorkspace } from './PluginWorkspace';
import { LessonDeliveries } from './LessonDeliveries';
import { DashboardLayoutSettings, OwnerDashboard } from './DashboardScreens';
import { Organization } from './Organization';
import { useLocation } from 'react-router-dom';
import { OwnerFrame } from './OwnerFrame';
import { OwnerPosts } from './OwnerPosts';
import { EditorPage } from '../../pages/admin/editor/EditorPage';
import { MediaScreen } from './MediaLibrary';

export function OwnerArea({
  page,
}: {
  page:
    | 'posts'
    | 'pages'
    | 'editor'
    | 'media'
    | 'collections'
    | 'taxonomy'
    | 'transfer'
    | 'plugins'
    | 'plugin-package'
    | 'plugin-workspace'
    | 'plugin-lesson-deliveries'
    | 'forms'
    | 'social'
    | 'analytics'
    | 'editorial'
    | 'store'
    | 'product'
    | 'dashboard'
    | 'layout';
}) {
  const location = useLocation();
  return (
    <OwnerFrame
      current={
        page === 'editor'
          ? new URLSearchParams(location.search).get('kind') === 'page' ||
            (location.state as { section?: string } | null)?.section === 'pages'
            ? 'pages'
            : 'posts'
          : page === 'product'
            ? 'store'
            : page.startsWith('plugin-')
              ? 'plugins'
              : page
      }
    >
      {(csrf) =>
        page === 'posts' || page === 'pages' ? (
          <OwnerPosts csrf={csrf} pagesOnly={page === 'pages'} />
        ) : page === 'editor' ? (
          <EditorPage csrf={csrf} />
        ) : page === 'transfer' ? (
          <Portability csrf={csrf} />
        ) : page === 'dashboard' ? (
          <OwnerDashboard csrf={csrf} />
        ) : page === 'layout' ? (
          <DashboardLayoutSettings csrf={csrf} />
        ) : page === 'store' ? (
          <StoreWorkspace csrf={csrf} />
        ) : page === 'product' ? (
          <ProductEditor key={location.pathname} csrf={csrf} />
        ) : page === 'editorial' ? (
          <EditorialSettings />
        ) : page === 'analytics' ? (
          <AnalyticsPage csrf={csrf} />
        ) : page === 'social' ? (
          <SocialPublishing csrf={csrf} />
        ) : page === 'forms' ? (
          <FormsPage csrf={csrf} />
        ) : page === 'plugins' ? (
          <Plugins csrf={csrf} />
        ) : page === 'plugin-package' ? (
          <PluginPackage csrf={csrf} />
        ) : page === 'plugin-workspace' ? (
          <PluginWorkspace csrf={csrf} />
        ) : page === 'plugin-lesson-deliveries' ? (
          <LessonDeliveries />
        ) : page === 'media' ? (
          <MediaScreen csrf={csrf} />
        ) : (
          <Organization page={page} csrf={csrf} />
        )
      }
    </OwnerFrame>
  );
}
