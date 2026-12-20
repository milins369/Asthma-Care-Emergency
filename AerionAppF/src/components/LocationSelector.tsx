import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {Check, ChevronDown, MapPin, Search, X} from 'lucide-react-native';
import {
  getCanonicalCountryName,
  getCitiesForState,
  getCountryCode,
  getCountries,
  getStatesForCountry,
} from '../data/locations';
import {
  fetchStationsForState,
  type AqiStationOption,
} from '../services/aqiService';
import {FONTS, RADII, SHADOWS, TYPOGRAPHY} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {DARK_AQI_COLORS} from '../theme/colors';
import type {LocationData} from '../types/models';
import {AnimatedPressable} from './AnimatedPressable';
import {AnimatedPopupModal} from './TransitionModal';

type PickerField = 'country' | 'state' | 'city';

interface OptionItem {
  key: string;
  label: string;
  stationId?: string;
  aqi?: number | null;
}

export interface LocationSelectorProps {
  value: LocationData;
  onChange: (next: LocationData) => void;
  compact?: boolean;
  /** When false (e.g., Profile & Onboarding), lists plain city names without live AQI station entries/badges. */
  includeAqiStations?: boolean;
}

function getAqiPillPalette(
  aqi: number,
  isDark: boolean,
): {bg: string; text: string} {
  if (isDark) {
    if (aqi <= 50) {
      return {bg: DARK_AQI_COLORS.goodSurface, text: DARK_AQI_COLORS.goodText};
    }
    if (aqi <= 100) {
      return {
        bg: DARK_AQI_COLORS.sensitiveSurface,
        text: DARK_AQI_COLORS.sensitiveText,
      };
    }
    if (aqi <= 150) {
      return {
        bg: DARK_AQI_COLORS.sensitiveSurface,
        text: DARK_AQI_COLORS.sensitiveScore,
      };
    }
    return {
      bg: DARK_AQI_COLORS.unhealthySurface,
      text: DARK_AQI_COLORS.unhealthyText,
    };
  }
  if (aqi <= 50) {
    return {bg: '#E8F5E9', text: '#1B5E20'};
  }
  if (aqi <= 100) {
    return {bg: '#FFF8E1', text: '#795548'};
  }
  if (aqi <= 150) {
    return {bg: '#FFF3E0', text: '#E65100'};
  }
  return {bg: '#FFEBEE', text: '#B71C1C'};
}

export function LocationSelector({
  value,
  onChange,
  compact = false,
  includeAqiStations = true,
}: LocationSelectorProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [activeField, setActiveField] = useState<PickerField | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [stateStations, setStateStations] = useState<AqiStationOption[]>([]);
  const [stateCities, setStateCities] = useState<string[]>([]);
  const [loadingStations, setLoadingStations] = useState(false);
  const [stationsNearbyFallback, setStationsNearbyFallback] = useState(false);
  const [stationsError, setStationsError] = useState<string | null>(null);

  const canonicalCountry = useMemo(
    () => getCanonicalCountryName(value.country, value.countryCode),
    [value.country, value.countryCode],
  );

  useEffect(() => {
    setStateStations([]);
    setStateCities([]);
    setStationsNearbyFallback(false);
    setStationsError(null);
  }, [canonicalCountry, value.state]);

  // Fetch area-wise AQI monitoring stations only when City / Area picker is opened (and enabled)
  useEffect(() => {
    if (!includeAqiStations || activeField !== 'city') {
      setLoadingStations(false);
      return;
    }
    const cleanCountry = canonicalCountry.trim();
    const cleanState = value.state.trim();
    if (!cleanCountry || !cleanState) {
      setStateStations([]);
      setStateCities([]);
      setStationsNearbyFallback(false);
      setStationsError(null);
      setLoadingStations(false);
      return;
    }

    let cancelled = false;
    setLoadingStations(true);
    setStationsError(null);

    fetchStationsForState(cleanCountry, cleanState)
      .then(result => {
        if (cancelled) {
          return;
        }
        setStateStations(result.nearbyFallback ? [] : result.stations);
        setStateCities(result.cities);
        setStationsNearbyFallback(false);
      })
      .catch(err => {
        if (cancelled) {
          return;
        }
        setStateStations([]);
        setStateCities([]);
        setStationsNearbyFallback(false);
        setStationsError(
          err instanceof Error
            ? err.message
            : 'Unable to fetch AQI monitoring areas right now.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingStations(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeField, canonicalCountry, includeAqiStations, value.state]);

  const rawOptions = useMemo<OptionItem[]>(() => {
    if (activeField === 'country') {
      return getCountries().map(name => ({
        key: `country:${name}`,
        label: name,
      }));
    }
    if (activeField === 'state') {
      return getStatesForCountry(canonicalCountry).map(name => ({
        key: `state:${name}`,
        label: name,
      }));
    }
    if (activeField === 'city') {
      const stationItems: OptionItem[] = includeAqiStations
        ? stateStations.map(station => ({
            key: `station:${station.stationId}`,
            label: station.name,
            stationId: station.stationId,
            aqi: station.aqi,
          }))
        : [];
      const stationLabelSet = new Set(
        stationItems.map(item => item.label.trim().toLowerCase()),
      );

      const offlineCities = getCitiesForState(canonicalCountry, value.state);
      const mergedCities = includeAqiStations ? stateCities : [];
      const cityNamesSource =
        offlineCities.length > 0 || mergedCities.length > 0
          ? [...offlineCities, ...mergedCities]
          : [];
      const cityItems: OptionItem[] = [];
      const seenCityLabels = new Set<string>();
      for (const name of cityNamesSource) {
        const key = name.trim().toLowerCase();
        if (!key || stationLabelSet.has(key) || seenCityLabels.has(key)) {
          continue;
        }
        seenCityLabels.add(key);
        cityItems.push({
          key: `city:${key}`,
          label: name,
        });
      }
      cityItems.sort((a, b) =>
        a.label.localeCompare(b.label, undefined, {sensitivity: 'base'}),
      );

      // If stations are fallback neighbors from adjacent states (e.g. Goa), show state's own cities first
      return stationsNearbyFallback
        ? [...cityItems, ...stationItems]
        : [...stationItems, ...cityItems];
    }
    return [];
  }, [
    activeField,
    canonicalCountry,
    includeAqiStations,
    stateCities,
    stateStations,
    stationsNearbyFallback,
    value.state,
  ]);

  const filteredOptions = useMemo<OptionItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return rawOptions;
    }
    return rawOptions.filter(item => item.label.toLowerCase().includes(q));
  }, [rawOptions, searchQuery]);

  const openPicker = (field: PickerField) => {
    setSearchQuery('');
    setActiveField(field);
  };

  const closeModal = () => {
    setActiveField(null);
    setSearchQuery('');
  };

  const handleSelectOption = (item: OptionItem) => {
    if (activeField === 'country') {
      const nextStates = getStatesForCountry(item.label);
      const nextCountryCode = getCountryCode(item.label);
      const nextState = nextStates[0] ?? '';
      onChange({
        country: item.label,
        state: nextState,
        city: '',
        ...(nextCountryCode ? {countryCode: nextCountryCode} : {}),
      });
    } else if (activeField === 'state') {
      const nextCountryCode =
        value.countryCode || getCountryCode(canonicalCountry);
      onChange({
        country: canonicalCountry || value.country,
        state: item.label,
        city: '',
        ...(nextCountryCode ? {countryCode: nextCountryCode} : {}),
      });
    } else if (activeField === 'city') {
      const nextCountryCode =
        value.countryCode || getCountryCode(canonicalCountry);
      onChange({
        country: canonicalCountry || value.country,
        state: value.state,
        city: item.label,
        ...(nextCountryCode ? {countryCode: nextCountryCode} : {}),
        ...(includeAqiStations && item.stationId
          ? {stationId: item.stationId}
          : {}),
      });
    }
    closeModal();
  };

  const handleApplyCustom = () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      return;
    }
    if (activeField === 'country') {
      const matched = getCountries().find(
        c => c.toLowerCase() === trimmed.toLowerCase(),
      );
      const chosenCountry = matched ?? trimmed;
      const nextStates = getStatesForCountry(chosenCountry);
      const nextCountryCode = getCountryCode(chosenCountry);
      onChange({
        country: chosenCountry,
        state: nextStates[0] ?? '',
        city: '',
        ...(nextCountryCode ? {countryCode: nextCountryCode} : {}),
      });
    } else if (activeField === 'state') {
      const nextCountryCode =
        value.countryCode || getCountryCode(canonicalCountry);
      onChange({
        country: canonicalCountry || value.country,
        state: trimmed,
        city: '',
        ...(nextCountryCode ? {countryCode: nextCountryCode} : {}),
      });
    } else if (activeField === 'city') {
      const matchedStation = includeAqiStations
        ? stateStations.find(
            s => s.name.toLowerCase() === trimmed.toLowerCase(),
          )
        : undefined;
      const nextCountryCode =
        value.countryCode || getCountryCode(canonicalCountry);
      onChange({
        country: canonicalCountry || value.country,
        state: value.state,
        city: matchedStation?.name ?? trimmed,
        ...(nextCountryCode ? {countryCode: nextCountryCode} : {}),
        ...(includeAqiStations && matchedStation?.stationId
          ? {stationId: matchedStation.stationId}
          : {}),
      });
    }
    closeModal();
  };

  const getFieldTitle = (field: PickerField): string => {
    if (field === 'country') {
      return 'Country';
    }
    if (field === 'state') {
      return 'State / Region';
    }
    return includeAqiStations ? 'City / Area' : 'City';
  };

  const getSelectedValue = (field: PickerField): string => {
    if (field === 'country') {
      return canonicalCountry || value.country;
    }
    return value[field];
  };

  const renderField = (field: PickerField) => {
    const label = getFieldTitle(field);
    const selectedValue = getSelectedValue(field);
    const showLoadingInline =
      includeAqiStations &&
      field === 'city' &&
      loadingStations &&
      Boolean(value.state.trim());

    return (
      <View
        key={field}
        style={[styles.fieldWrap, compact && styles.fieldWrapCompact]}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <AnimatedPressable
          onPress={() => openPicker(field)}
          style={[
            styles.selectorButton,
            compact && styles.selectorButtonCompact,
          ]}
          testID={`location-picker-${field}`}>
          <Text
            style={[
              styles.selectorText,
              !selectedValue && styles.selectorPlaceholder,
            ]}
            numberOfLines={1}>
            {selectedValue ||
              (showLoadingInline ? 'Loading AQI areas...' : `Select ${label}`)}
          </Text>
          {showLoadingInline ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <ChevronDown size={18} color={colors.textSecondary} />
          )}
        </AnimatedPressable>
      </View>
    );
  };

  const selectedModalValue = activeField ? getSelectedValue(activeField) : '';
  const searchPlaceholder =
    activeField === 'country'
      ? 'Search country...'
      : activeField === 'state'
      ? 'Search state / region...'
      : includeAqiStations
      ? 'Search area / city or enter custom...'
      : 'Search city or enter custom...';

  return (
    <View style={styles.container}>
      {renderField('country')}
      {renderField('state')}
      {renderField('city')}

      <AnimatedPopupModal
        visible={activeField !== null}
        onRequestClose={closeModal}
        onBackdropPress={closeModal}
        contentWrapperStyle={styles.modalCardWrap}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={styles.modalTitleGroup}>
              <Text style={styles.modalTitle}>
                Select {activeField ? getFieldTitle(activeField) : ''}
              </Text>
              {activeField === 'city' && value.state ? (
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {value.state}, {canonicalCountry || value.country}
                </Text>
              ) : null}
            </View>
            <AnimatedPressable
              onPress={closeModal}
              style={styles.closeBtn}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
              testID="location-modal-close">
              <X size={20} color={colors.black} />
            </AnimatedPressable>
          </View>

          <View style={styles.searchRow}>
            <View style={styles.searchInputWrap}>
              <Search size={16} color={colors.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={searchPlaceholder}
                placeholderTextColor={colors.textMuted}
                style={styles.searchInput}
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleApplyCustom}
                testID="location-search-input"
              />
              {searchQuery.length > 0 ? (
                <AnimatedPressable
                  onPress={() => setSearchQuery('')}
                  hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
                  <X size={15} color={colors.textMuted} />
                </AnimatedPressable>
              ) : null}
            </View>
            {searchQuery.trim().length > 0 ? (
              <AnimatedPressable
                onPress={handleApplyCustom}
                style={styles.applyBtn}
                testID="location-apply-custom">
                <Text style={styles.applyBtnText}>Use</Text>
              </AnimatedPressable>
            ) : null}
          </View>

          {includeAqiStations && activeField === 'city' && loadingStations ? (
            <View style={styles.infoBanner}>
              <ActivityIndicator size="small" color={colors.black} />
              <Text style={styles.infoBannerText}>
                Loading live AQI areas for {value.state}...
              </Text>
            </View>
          ) : null}

          {includeAqiStations &&
          activeField === 'city' &&
          !loadingStations &&
          (stationsNearbyFallback || stateStations.length > 0) ? (
            <View style={styles.infoBanner}>
              <MapPin size={14} color={colors.black} />
              <Text style={styles.infoBannerText}>
                {stationsNearbyFallback
                  ? `Showing all cities in ${value.state} + nearest live AQI areas`
                  : `${stateStations.length} live AQI areas + all cities in ${value.state}`}
              </Text>
            </View>
          ) : null}

          {includeAqiStations &&
          activeField === 'city' &&
          stationsError &&
          !loadingStations &&
          rawOptions.length === 0 ? (
            <Text style={styles.fallbackNotice}>
              Live area list unavailable ({stationsError}). Type any city above
              to apply.
            </Text>
          ) : null}

          <FlatList
            data={filteredOptions}
            keyExtractor={item => item.key}
            style={styles.optionsList}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={24}
            maxToRenderPerBatch={32}
            renderItem={({item}) => {
              const isSelected =
                Boolean(selectedModalValue) &&
                selectedModalValue.toLowerCase() === item.label.toLowerCase() &&
                (!item.stationId ||
                  !value.stationId ||
                  item.stationId === value.stationId);
              const pillPalette =
                typeof item.aqi === 'number'
                  ? getAqiPillPalette(item.aqi, isDark)
                  : null;

              return (
                <AnimatedPressable
                  onPress={() => handleSelectOption(item)}
                  style={[
                    styles.optionRow,
                    isSelected && styles.optionRowSelected,
                  ]}>
                  <Text
                    style={[
                      styles.optionText,
                      isSelected && styles.optionTextSelected,
                    ]}
                    numberOfLines={2}>
                    {item.label}
                  </Text>
                  <View style={styles.optionRight}>
                    {typeof item.aqi === 'number' && pillPalette ? (
                      <View
                        style={[
                          styles.aqiMiniBadge,
                          {backgroundColor: pillPalette.bg},
                        ]}>
                        <Text
                          style={[
                            styles.aqiMiniText,
                            {color: pillPalette.text},
                          ]}>
                          AQI {item.aqi}
                        </Text>
                      </View>
                    ) : activeField === 'city' && item.stationId ? (
                      <View style={styles.aqiOfflineBadge}>
                        <Text style={styles.aqiOfflineText}>--</Text>
                      </View>
                    ) : null}
                    {isSelected ? (
                      <Check size={18} color={colors.black} />
                    ) : null}
                  </View>
                </AnimatedPressable>
              );
            }}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                {searchQuery.trim()
                  ? `No matches found for "${searchQuery.trim()}". Tap "Use" above to apply it directly.`
                  : activeField === 'city'
                  ? 'No cities found for this state. Type any city or area above and tap Use.'
                  : 'No options available. Type a custom value above and tap Use.'}
              </Text>
            }
          />
        </View>
      </AnimatedPopupModal>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  container: {
    width: '100%',
  },
  fieldWrap: {
    marginBottom: 14,
  },
  fieldWrapCompact: {
    marginBottom: 10,
  },
  fieldLabel: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONTS.body,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  selectorButton: {
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: colors.tonalNeutral,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  selectorButtonCompact: {
    minHeight: 44,
    borderRadius: RADII.sm,
  },
  selectorText: {
    ...TYPOGRAPHY.body,
    color: colors.textPrimary,
    flex: 1,
  },
  selectorPlaceholder: {
    color: colors.textMuted,
  },
  modalCardWrap: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '80%',
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: RADII.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    ...(isDark ? {} : SHADOWS.elevated),
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 12,
  },
  modalTitleGroup: {
    flex: 1,
  },
  modalTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: colors.textPrimary,
  },
  modalSubtitle: {
    ...TYPOGRAPHY.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.tonalNeutral,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 12,
    minHeight: 44,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    ...TYPOGRAPHY.body,
    color: colors.textPrimary,
    paddingVertical: 8,
  },
  applyBtn: {
    paddingHorizontal: 16,
    minHeight: 44,
    borderRadius: RADII.md,
    backgroundColor: colors.primaryAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    ...TYPOGRAPHY.primaryButton,
    color: isDark ? '#1A1D21' : colors.black,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.softBlueSurface,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  infoBannerText: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  fallbackNotice: {
    ...TYPOGRAPHY.caption,
    color: colors.textMuted,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  optionsList: {
    maxHeight: 340,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
    marginBottom: 4,
    gap: 10,
  },
  optionRowSelected: {
    backgroundColor: colors.softBlueSurface,
  },
  optionText: {
    ...TYPOGRAPHY.body,
    color: colors.textPrimary,
    flex: 1,
  },
  optionTextSelected: {
    fontFamily: FONTS.title,
  },
  optionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aqiMiniBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  aqiMiniText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONTS.title,
    fontSize: 11,
  },
  aqiOfflineBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
  },
  aqiOfflineText: {
    ...TYPOGRAPHY.caption,
    color: colors.textMuted,
    fontSize: 11,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 24,
    paddingHorizontal: 12,
  },
});
