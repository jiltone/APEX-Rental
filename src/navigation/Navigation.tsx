import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer, type Theme as NavigationTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { BlurView } from 'expo-blur';
import type { ComponentType } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import {
  AccountDetailScreen,
  AccountFormScreen,
  AccountingScreen,
  AuditLogScreen,
  JournalFormScreen,
  OpeningBalanceScreen,
  ReconcileScreen,
} from '../screens/Accounting';
import { BackupScreen } from '../screens/Backup';
import { BikeDetailScreen, BikeFormScreen, BikesScreen, BikeValueScreen } from '../screens/Bikes';
import { BookingDetailScreen } from '../screens/BookingDetail';
import { BookingFormScreen } from '../screens/BookingForm';
import { BookingsScreen } from '../screens/Bookings';
import { CustomerDetailScreen, CustomerFormScreen, CustomersScreen } from '../screens/Customers';
import { DashboardScreen } from '../screens/Dashboard';
import { HandoverScreen, ReturnScreen } from '../screens/Handover';
import { LoanDetailScreen, LoanFormScreen, LoanPaymentScreen, LoansScreen } from '../screens/Loans';
import { BillsScreen, ExpenseFormScreen, IncomeExpensesScreen, MoneyFormScreen } from '../screens/Money';
import { MoreScreen, RemindersScreen, SearchScreen } from '../screens/More';
import { ReportsScreen, ReportViewScreen } from '../screens/Reports';
import {
  AccountingSettingsScreen,
  BusinessSettingsScreen,
  ListSettingsScreen,
  ReminderSettingsScreen,
  RentalSettingsScreen,
  SecuritySettingsScreen,
  SettingsScreen,
} from '../screens/Settings';
import { EntryDetailScreen, TransactionsScreen } from '../screens/Transactions';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { fonts, sizes, spacing, typography, type Theme } from '../theme/tokens';
import type { ScreenProps, StackParams, TabParams } from './types';

const Tab = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<StackParams>();

function navigationTheme({ colors, isDark }: Theme): NavigationTheme {
  const base = isDark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accentText,
      background: colors.bg,
      card: colors.bg,
      text: colors.text,
      border: colors.border,
    },
  };
}

function tabStack(Root: ComponentType<ScreenProps<'Root'>>) {
  return function TabStack() {
    const { colors } = useTheme();
    return (
      <Stack.Navigator
        screenOptions={{
          headerShadowVisible: false,
          headerTitleAlign: 'center',
          headerTitleStyle: { fontFamily: fonts.family, fontWeight: '600', fontSize: typography.body.fontSize, color: colors.text },
          headerTintColor: colors.accentText,
          headerStyle: { backgroundColor: colors.bg },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.bg },
          animation: Platform.select({ android: 'fade_from_bottom', default: 'default' }),
        }}>
        <Stack.Screen name="Root" component={Root} options={{ headerShown: false }} />
        <Stack.Screen name="BikeDetail" component={BikeDetailScreen} options={{ title: 'Motorcycle' }} />
        <Stack.Screen name="BikeForm" component={BikeFormScreen} options={{ title: 'Add motorcycle' }} />
        <Stack.Screen name="BikeValue" component={BikeValueScreen} options={{ title: 'Value and depreciation' }} />
        <Stack.Screen name="CustomerDetail" component={CustomerDetailScreen} options={{ title: 'Customer' }} />
        <Stack.Screen name="CustomerForm" component={CustomerFormScreen} options={{ title: 'Add customer' }} />
        <Stack.Screen name="BookingDetail" component={BookingDetailScreen} options={{ title: 'Booking' }} />
        <Stack.Screen name="BookingForm" component={BookingFormScreen} options={{ title: 'New booking' }} />
        <Stack.Screen name="Handover" component={HandoverScreen} options={{ title: 'Hand over bike' }} />
        <Stack.Screen name="Return" component={ReturnScreen} options={{ title: 'Return bike' }} />
        <Stack.Screen name="Transactions" component={TransactionsScreen} options={{ title: 'Transactions' }} />
        <Stack.Screen name="EntryDetail" component={EntryDetailScreen} options={{ title: 'Transaction' }} />
        <Stack.Screen
          name="IncomeExpenses"
          component={IncomeExpensesScreen}
          options={{ title: 'Income and expenses' }}
        />
        <Stack.Screen name="ExpenseForm" component={ExpenseFormScreen} options={{ title: 'Record expense' }} />
        <Stack.Screen name="MoneyForm" component={MoneyFormScreen} options={{ title: '' }} />
        <Stack.Screen name="Bills" component={BillsScreen} options={{ title: 'Unpaid bills' }} />
        <Stack.Screen name="Loans" component={LoansScreen} options={{ title: 'Loans and finance' }} />
        <Stack.Screen name="LoanDetail" component={LoanDetailScreen} options={{ title: 'Loan' }} />
        <Stack.Screen name="LoanForm" component={LoanFormScreen} options={{ title: 'Add loan or finance' }} />
        <Stack.Screen name="LoanPayment" component={LoanPaymentScreen} options={{ title: 'Pay instalment' }} />
        <Stack.Screen name="Accounting" component={AccountingScreen} options={{ title: 'Accounting' }} />
        <Stack.Screen name="AccountDetail" component={AccountDetailScreen} options={{ title: 'Account' }} />
        <Stack.Screen name="AccountForm" component={AccountFormScreen} options={{ title: 'Add account' }} />
        <Stack.Screen name="JournalForm" component={JournalFormScreen} options={{ title: 'Journal entry' }} />
        <Stack.Screen name="OpeningBalance" component={OpeningBalanceScreen} options={{ title: 'Opening balance' }} />
        <Stack.Screen name="Reconcile" component={ReconcileScreen} options={{ title: 'Reconcile account' }} />
        <Stack.Screen name="AuditLog" component={AuditLogScreen} options={{ title: 'Change history' }} />
        <Stack.Screen name="Reports" component={ReportsScreen} options={{ title: 'Reports' }} />
        <Stack.Screen name="ReportView" component={ReportViewScreen} options={{ title: 'Report' }} />
        <Stack.Screen name="Reminders" component={RemindersScreen} options={{ title: 'Reminders' }} />
        <Stack.Screen name="Search" component={SearchScreen} options={{ title: 'Search' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
        <Stack.Screen
          name="BusinessSettings"
          component={BusinessSettingsScreen}
          options={{ title: 'Business and agreement' }}
        />
        <Stack.Screen name="RentalSettings" component={RentalSettingsScreen} options={{ title: 'Rates and charges' }} />
        <Stack.Screen
          name="AccountingSettings"
          component={AccountingSettingsScreen}
          options={{ title: 'Accounting and tax' }}
        />
        <Stack.Screen
          name="ListSettings"
          component={ListSettingsScreen}
          options={{ title: 'Categories and methods' }}
        />
        <Stack.Screen
          name="ReminderSettings"
          component={ReminderSettingsScreen}
          options={{ title: 'Reminder settings' }}
        />
        <Stack.Screen name="SecuritySettings" component={SecuritySettingsScreen} options={{ title: 'App lock' }} />
        <Stack.Screen name="Backup" component={BackupScreen} options={{ title: 'Backup and account' }} />
      </Stack.Navigator>
    );
  };
}

const tabs: { name: keyof TabParams; icon: IconName; component: ComponentType }[] = [
  { name: 'Dashboard', icon: 'view-dashboard', component: tabStack(DashboardScreen) },
  { name: 'Bookings', icon: 'ticket-confirmation', component: tabStack(BookingsScreen) },
  { name: 'Bikes', icon: 'motorbike', component: tabStack(BikesScreen) },
  { name: 'Customers', icon: 'account-group', component: tabStack(CustomersScreen) },
  { name: 'More', icon: 'menu', component: tabStack(MoreScreen) },
];

// Android uses a solid bar: live blur there costs frames on low-end phones.
function TabBarBackground() {
  const { isDark } = useTheme();
  const styles = useStyles(makeStyles);
  return Platform.OS === 'android' ? (
    <View style={[StyleSheet.absoluteFill, styles.tabFill]} />
  ) : (
    <BlurView tint={isDark ? 'dark' : 'light'} intensity={60} style={[StyleSheet.absoluteFill, styles.tabFill]} />
  );
}

export function Navigation() {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <NavigationContainer theme={navigationTheme(theme)}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.accentText,
          tabBarInactiveTintColor: colors.textFaint,
          tabBarLabelStyle: [typography.tab, width < sizes.narrow && styles.narrowLabel],
          tabBarStyle: [styles.tabBar, { height: sizes.tabBar + insets.bottom }],
          tabBarItemStyle: styles.tabItem,
          tabBarBackground: TabBarBackground,
          tabBarHideOnKeyboard: Platform.OS === 'android',
        }}>
        {tabs.map(({ name, icon, component }) => (
          <Tab.Screen
            key={name}
            name={name}
            component={component}
            options={{
              tabBarIcon: ({ focused }) => (
                <Icon name={icon} size="iconLg" color={focused ? 'accentText' : 'textFaint'} />
              ),
            }}
          />
        ))}
      </Tab.Navigator>
    </NavigationContainer>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    tabBar: {
      position: 'absolute',
      borderTopWidth: sizes.hairline,
      borderTopColor: colors.border,
      backgroundColor: 'transparent',
      elevation: 0,
    },
    // The longest labels do not fit five tabs on the smallest phones.
    narrowLabel: { fontSize: 9 },
    tabItem: { paddingVertical: spacing.xs, paddingHorizontal: 0 },
    tabFill: { backgroundColor: colors.tabBar },
  });
