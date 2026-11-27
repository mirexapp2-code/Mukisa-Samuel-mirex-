export const ADMOB_APP_ID = 'ca-app-pub-7406971413310287~8021856902';
export const ADMOB_REWARDED_AD_UNIT_ID = 'ca-app-pub-7406971413310287/6552154721';

interface AdMobBridgeWindow extends Window {
  AdMob?: {
    showRewardVideoAd?: (opts: {
      adId: string;
      appId?: string;
    }) => Promise<{ rewarded?: boolean }>;
  };
  AndroidAdMob?: {
    showRewardedAd?: (adUnitId: string) => void;
  };
  Capacitor?: {
    Plugins?: {
      AdMob?: {
        prepareRewardVideoAd?: (opts: { adId: string }) => Promise<void>;
        showRewardVideoAd?: () => Promise<{ type?: string; amount?: number }>;
      };
    };
  };
}

export async function triggerRealRewardedAd(): Promise<{
  rewarded: boolean;
  status: 'rewarded' | 'cancelled' | 'native_sdk_required';
  message: string;
}> {
  const w = window as AdMobBridgeWindow;

  try {
    if (w.Capacitor?.Plugins?.AdMob?.showRewardVideoAd) {
      if (w.Capacitor.Plugins.AdMob.prepareRewardVideoAd) {
        await w.Capacitor.Plugins.AdMob.prepareRewardVideoAd({
          adId: ADMOB_REWARDED_AD_UNIT_ID,
        });
      }
      const res = await w.Capacitor.Plugins.AdMob.showRewardVideoAd();
      if (res && (res.amount || res.type)) {
        return {
          rewarded: true,
          status: 'rewarded',
          message: 'Rewarded ad completed via AdMob.',
        };
      }
      return {
        rewarded: false,
        status: 'cancelled',
        message: 'Ad closed before reward completed.',
      };
    }

    if (w.AdMob?.showRewardVideoAd) {
      const res = await w.AdMob.showRewardVideoAd({
        adId: ADMOB_REWARDED_AD_UNIT_ID,
        appId: ADMOB_APP_ID,
      });
      if (res?.rewarded) {
        return {
          rewarded: true,
          status: 'rewarded',
          message: 'Rewarded ad completed via AdMob.',
        };
      }
      return {
        rewarded: false,
        status: 'cancelled',
        message: 'Ad closed before reward completed.',
      };
    }

    if (w.AndroidAdMob?.showRewardedAd) {
      w.AndroidAdMob.showRewardedAd(ADMOB_REWARDED_AD_UNIT_ID);
      return {
        rewarded: false,
        status: 'cancelled',
        message: 'Rewarded ad launched in Android host.',
      };
    }
  } catch {
    return {
      rewarded: false,
      status: 'cancelled',
      message: 'Could not load rewarded ad right now. Please try again.',
    };
  }

  return {
    rewarded: false,
    status: 'native_sdk_required',
    message: `Rewarded Ad Unit (${ADMOB_REWARDED_AD_UNIT_ID}) is configured for the Android AdMob runtime. On web browser, earn real UGX via Daily 9 AM Quiz & Refer & Earn.`,
  };
}
