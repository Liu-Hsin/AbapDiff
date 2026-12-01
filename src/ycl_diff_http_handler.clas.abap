CLASS ycl_diff_http_handler DEFINITION PUBLIC FINAL CREATE PUBLIC.

  PUBLIC SECTION.
    INTERFACES if_http_extension.

  PRIVATE SECTION.
    TYPES: BEGIN OF ty_json_version,
             versno  TYPE string,
             korrnum TYPE string,
             author  TYPE string,
             date    TYPE string,
             time    TYPE string,
           END OF ty_json_version.
    TYPES tt_json_version TYPE STANDARD TABLE OF ty_json_version WITH EMPTY KEY.

    TYPES: BEGIN OF ty_json_line,
             no   TYPE i,
             text TYPE string,
           END OF ty_json_line.
    TYPES tt_json_line TYPE STANDARD TABLE OF ty_json_line WITH EMPTY KEY.

    TYPES: BEGIN OF ty_json_file,
             name     TYPE string,
             versions TYPE tt_json_version,
             left     TYPE tt_json_line,
             right    TYPE tt_json_line,
           END OF ty_json_file.
    TYPES tt_json_file TYPE STANDARD TABLE OF ty_json_file WITH EMPTY KEY.

    TYPES: BEGIN OF ty_response,
             files TYPE tt_json_file,
           END OF ty_response.

    TYPES: BEGIN OF ty_error,
             error TYPE string,
           END OF ty_error.

    CLASS-METHODS map_lines
      IMPORTING it_lines TYPE yif_diff_types=>tt_line
      RETURNING VALUE(rt) TYPE tt_json_line.

    CLASS-METHODS serialize
      IMPORTING iv_data TYPE data
      RETURNING VALUE(rv_json) TYPE string.

ENDCLASS.



CLASS YCL_DIFF_HTTP_HANDLER IMPLEMENTATION.


  METHOD if_http_extension~handle_request.
    DATA: lv_action    TYPE string,
          lv_prog      TYPE string,
          lv_from      TYPE string,
          lv_to        TYPE string,
          lv_mode      TYPE string,
          lv_json      TYPE string,
          lv_reason    TYPE string,
          lv_status    TYPE i,
          ls_response  TYPE ty_response,
          ls_file      TYPE ty_json_file,
          ls_version   TYPE ty_json_version,
          ls_error     TYPE ty_error,
          lt_versions  TYPE yif_diff_types=>tt_version,
          lt_files     TYPE ycl_diff_model=>tt_name,
          ls_from      TYPE yif_diff_types=>ty_snapshot,
          ls_to        TYPE yif_diff_types=>ty_snapshot,
          ls_left      TYPE yif_diff_types=>ty_file,
          ls_right     TYPE yif_diff_types=>ty_file,
          ls_extra     TYPE yif_diff_types=>ty_file.

    lv_action = server->request->get_form_field( 'action' ).
    lv_prog   = to_upper( condense( server->request->get_form_field( 'prog' ) ) ).
    lv_from   = condense( server->request->get_form_field( 'from' ) ).
    lv_to     = condense( server->request->get_form_field( 'to' ) ).
    lv_mode   = condense( server->request->get_form_field( 'mode' ) ).
    IF lv_mode IS INITIAL.
      lv_mode = 'REQ'.
    ENDIF.

    IF lv_action IS INITIAL OR lv_prog IS INITIAL.
      lv_status = 400.
      lv_reason = 'Bad Request'.
      CLEAR ls_error.
      ls_error-error = 'action and prog are required'.
      lv_json = serialize( ls_error ).
    ELSE.
      FIND REGEX '^[A-Z0-9_/]{1,40}$' IN lv_prog.
      IF sy-subrc <> 0.
        lv_status = 400.
        lv_reason = 'Bad Request'.
        CLEAR ls_error.
        ls_error-error = 'invalid program name'.
        lv_json = serialize( ls_error ).
      ELSEIF ycl_diff_auth=>check( iv_objname = lv_prog ) = abap_false.
        lv_status = 403.
        lv_reason = 'Forbidden'.
        CLEAR ls_error.
        ls_error-error = 'no authorization'.
        lv_json = serialize( ls_error ).
      ELSE.
        lv_status = 200.
        lv_reason = 'OK'.

        CASE lv_action.
          WHEN 'versions'.
            CLEAR ls_response.
            lt_files = ycl_diff_model=>get_files( lv_prog ).

            LOOP AT lt_files INTO DATA(lv_file).
              CLEAR ls_file.
              ls_file-name = lv_file.

              lt_versions = ycl_diff_source=>get_versions( iv_objname = lv_file ).
              LOOP AT lt_versions INTO DATA(ls_ver).
                CLEAR ls_version.
                ls_version-versno  = ls_ver-versno.
                ls_version-korrnum = ls_ver-korrnum.
                ls_version-author  = ls_ver-author.
                ls_version-date    = ls_ver-datum.
                ls_version-time    = ls_ver-zeit.
                APPEND ls_version TO ls_file-versions.
              ENDLOOP.

              APPEND ls_file TO ls_response-files.
            ENDLOOP.

            lv_json = serialize( ls_response ).

          WHEN 'diff'.
            ls_from = ycl_diff_model=>build_snapshot(
              iv_prog = lv_prog iv_boundary = lv_from iv_mode = lv_mode ).
            ls_to = ycl_diff_model=>build_snapshot(
              iv_prog = lv_prog iv_boundary = lv_to iv_mode = lv_mode ).

            CLEAR ls_response.

            LOOP AT ls_from-files INTO ls_left.
              CLEAR ls_file.
              ls_file-name = ls_left-name.
              ls_file-left = map_lines( ls_left-left ).

              CLEAR ls_right.
              READ TABLE ls_to-files WITH KEY name = ls_left-name INTO ls_right.
              ls_file-right = map_lines( ls_right-left ).

              APPEND ls_file TO ls_response-files.
            ENDLOOP.

            LOOP AT ls_to-files INTO ls_extra.
              READ TABLE ls_from-files WITH KEY name = ls_extra-name TRANSPORTING NO FIELDS.
              IF sy-subrc <> 0.
                CLEAR ls_file.
                ls_file-name = ls_extra-name.
                ls_file-right = map_lines( ls_extra-left ).
                APPEND ls_file TO ls_response-files.
              ENDIF.
            ENDLOOP.

            lv_json = serialize( ls_response ).

          WHEN OTHERS.
            lv_status = 400.
            lv_reason = 'Bad Request'.
            CLEAR ls_error.
            ls_error-error = 'unknown action'.
            lv_json = serialize( ls_error ).
        ENDCASE.
      ENDIF.
    ENDIF.

    server->response->set_header_field(
      name  = 'content-type'
      value = 'application/json; charset=utf-8' ).
    server->response->set_status( code = lv_status reason = lv_reason ).
    server->response->set_cdata( lv_json ).
  ENDMETHOD.


  METHOD map_lines.
    LOOP AT it_lines INTO DATA(ls_line).
      APPEND VALUE #( no = ls_line-no text = ls_line-text ) TO rt.
    ENDLOOP.
  ENDMETHOD.


  METHOD serialize.
    rv_json = /ui2/cl_json=>serialize(
      data        = iv_data
      compress    = /ui2/cl_json=>c_bool-true
      pretty_name = /ui2/cl_json=>pretty_mode-low_case ).
  ENDMETHOD.
ENDCLASS.
