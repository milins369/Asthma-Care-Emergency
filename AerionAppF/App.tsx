import React, {useEffect} from 'react';
import {StyleSheet} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {AerionOpeningOverlay} from './src/components/AerionOpeningOverlay';
import {LocationPermissionGate} from './src/components/LocationPermissionGate';
import {OpeningTransitionProvider} from './src/components/OpeningTransitionContext';
import {AppProvider} from './src/context/AppContext';
import {AppNavigator} from './src/navigation/AppNavigator';
import {registerAlarmForegroundHandler} from './src/services/alarmService';
import {ThemeProvider} from './src/theme/ThemeContext';

export function App(): React.JSX.Element {
  useEffect(() => {
    const unsubscribe = registerAlarmForegroundHandler();
    return unsubscribe;
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AppProvider>
            <OpeningTransitionProvider>
              <LocationPermissionGate>
                <AppNavigator />
              </LocationPermissionGate>
              <AerionOpeningOverlay />
            </OpeningTransitionProvider>
          </AppProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

export default App;
