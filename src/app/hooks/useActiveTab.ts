import { useCallback, useEffect, useState } from "react";
import {
  getActiveTabInfo,
  subscribeToActiveTabChanges,
} from "../../shared/services/active-tab";
import type { ActiveTabState } from "../../shared/types/tab";

export function useActiveTab() {
  const [tabState, setTabState] = useState<ActiveTabState>({
    status: "loading",
  });
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadActiveTab = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setIsRefreshing(true);
    }
    const nextState = await getActiveTabInfo();
    setTabState(nextState);
    if (showSpinner) {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    getActiveTabInfo().then((nextState) => {
      if (active) {
        setTabState(nextState);
      }
    });

    const unsubscribe = subscribeToActiveTabChanges(() => {
      void getActiveTabInfo().then((nextState) => {
        if (active) {
          setTabState(nextState);
        }
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const refresh = useCallback(() => {
    void loadActiveTab(true);
  }, [loadActiveTab]);

  return {
    tabState,
    isRefreshing,
    refresh,
  };
}
