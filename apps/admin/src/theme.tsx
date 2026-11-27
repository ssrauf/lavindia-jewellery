import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/jost/400.css';
import '@fontsource/jost/500.css';
import '@fontsource/jost/600.css';
import { createTheme, alpha } from '@mui/material/styles';

export const theme = createTheme({
  palette: { mode: 'light', primary: { main: '#B0126F', light: '#FFD1F2', dark: '#850B52', contrastText: '#FFFFFF' }, secondary: { main: '#FF4BC1', light: '#FFD1F2', dark: '#D92BA0', contrastText: '#3A0F2E' }, background: { default: '#FFF8FC', paper: '#FFFFFF' }, text: { primary: '#3A0F2E', secondary: '#7C6175' }, divider: '#F2DDEB', success: { main: '#247A58', light: '#E5F5ED' }, warning: { main: '#A56600', light: '#FFF3D9' }, error: { main: '#B3264A', light: '#FFE8EF' }, info: { main: '#6B3E9C', light: '#F0E9FA' } },
  typography: { fontFamily: 'Jost, sans-serif', h1: { fontFamily: 'Cormorant Garamond, serif', fontWeight: 600 }, h2: { fontFamily: 'Cormorant Garamond, serif', fontWeight: 600 }, h3: { fontFamily: 'Cormorant Garamond, serif', fontWeight: 600 }, h4: { fontFamily: 'Cormorant Garamond, serif', fontWeight: 600 }, h5: { fontFamily: 'Cormorant Garamond, serif', fontWeight: 600 }, h6: { fontWeight: 600 }, button: { textTransform: 'none', fontWeight: 600 } },
  shape: { borderRadius: 16 },
  shadows: Array(25).fill(`0 8px 24px ${alpha('#B0126F', 0.08)}`) as any,
  components: {
    MuiCssBaseline: { styleOverrides: { body: { backgroundColor: '#FFF8FC', color: '#3A0F2E' }, '*:focus-visible': { outline: '3px solid #FF66D1', outlineOffset: 2 } } },
    MuiCard: { styleOverrides: { root: { border: '1px solid #F2DDEB', boxShadow: `0 8px 24px ${alpha('#B0126F', 0.08)}`, borderRadius: 16 } } },
    MuiButton: { styleOverrides: { root: { minHeight: 44, borderRadius: 12, paddingInline: 18 } } },
    MuiIconButton: { styleOverrides: { root: { minWidth: 44, minHeight: 44 } } },
    MuiTextField: { defaultProps: { variant: 'outlined', size: 'small' }, styleOverrides: { root: { '& .MuiOutlinedInput-root': { borderRadius: 12, minHeight: 44 } } } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 12 } } },
    MuiChip: { styleOverrides: { root: { fontWeight: 600, borderRadius: 10 } } },
    MuiTab: { styleOverrides: { root: { minHeight: 48, textTransform: 'none', fontWeight: 600 } } },
    MuiTableCell: { styleOverrides: { root: { borderColor: '#F2DDEB' } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 18 } } },
  },
});
