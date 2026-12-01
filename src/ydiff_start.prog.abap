
report ydiff_start.
data lt_params type tihttpnvp.



start-of-selection.

  cl_http_ext_webapp=>create_url_for_bsp_application(
    exporting
      bsp_application      = 'YDIFF_UI'
      bsp_start_page       = 'index.htm'
      bsp_start_parameters = lt_params
    importing
      abs_url              = data(lv_url) ).

  cl_gui_frontend_services=>execute(
    exporting
      document = lv_url
    exceptions
      others   = 1 ).

  if sy-subrc <> 0.
    message 'Could not start browser' type 'W'.
  endif.
