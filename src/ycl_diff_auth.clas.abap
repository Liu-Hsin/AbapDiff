CLASS ycl_diff_auth DEFINITION PUBLIC FINAL CREATE PUBLIC.

  PUBLIC SECTION.
    CLASS-METHODS check
      IMPORTING iv_objname TYPE string
                iv_objtype TYPE string DEFAULT 'REPS'
      RETURNING VALUE(rv_ok) TYPE abap_bool.

ENDCLASS.

CLASS ycl_diff_auth IMPLEMENTATION.

  METHOD check.
    DATA lv_objname TYPE vrsd-objname.
    DATA lv_objtype TYPE vrsd-objtype.

    lv_objname = iv_objname.
    lv_objtype = iv_objtype.

    AUTHORITY-CHECK OBJECT 'S_DEVELOP'
      ID 'OBJTYPE' FIELD lv_objtype
      ID 'OBJNAME' FIELD lv_objname
      ID 'ACTVT'  FIELD '03'.

    rv_ok = xsdbool( sy-subrc = 0 ).
  ENDMETHOD.

ENDCLASS.

